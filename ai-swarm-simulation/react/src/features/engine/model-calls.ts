import type { NamedModel } from '@/features/llm/provider';
import type { EngineEvents } from './types';

/**
 * How the language-model engine calls models: a fallback pool that races a
 * slow model against the next one, and helpers to split a step into parallel
 * batches and merge what comes back.
 */

/** One retry at most: a failing key or quota must not turn into a request storm. */
export const MAX_RETRIES = 1;

/** A single model call may not hang the run longer than this. */
const CALL_TIMEOUT_MS = 90_000;

/**
 * A model still silent after this long gets the next model raced against it.
 * The wait grows with how long this engine's calls usually take, so a slow but
 * steady model (free tiers answer in 20-45 s) is not raced on every call: each
 * race costs a request against the free daily quota.
 */
const HEDGE_AFTER_MS = 25_000;

const HEDGE_TYPICAL_FACTOR = 1.5;

/** Weight of the newest answer in the running typical call time. */
const TYPICAL_SMOOTHING = 0.3;

/**
 * Whether the next model in the list is worth trying after this error. Almost
 * always: a free model can be busy (429), gone (404), lack structured output
 * (400) or time out, and the next one may not. Not when the run was stopped,
 * and not for a rejected key (401/403): every model shares that key.
 */
function canAnotherModelHelp(error: unknown, runSignal: AbortSignal): boolean {
    if (runSignal.aborted) return false;
    if (typeof error !== 'object' || error === null) return false;
    const status = 'statusCode' in error ? error.statusCode : undefined;
    return status !== 401 && status !== 403;
}

/** The provider refused a forced tool call (400), or the model answered without one anyway. */
export function refusedForcedTool(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) return false;
    if ('name' in error && error.name === 'AI_ToolChoiceViolationError') return true;
    return 'statusCode' in error && error.statusCode === 400;
}

export type Call<T> = (model: NamedModel['model'], signal: AbortSignal) => Promise<T>;

/** Total tokens of a `generateObject` result, when the provider reports them. */
function tokensOf(result: unknown): number {
    if (typeof result !== 'object' || result === null || !('usage' in result)) return 0;
    const { usage } = result;
    return typeof usage === 'object' && usage !== null && 'totalTokens' in usage && typeof usage.totalTokens === 'number' ? usage.totalTokens : 0;
}

function shortError(error: unknown): string {
    if (typeof error !== 'object' || error === null) return String(error);
    const status = 'statusCode' in error && typeof error.statusCode === 'number' ? `${error.statusCode} ` : '';
    const name = 'name' in error && typeof error.name === 'string' ? error.name : 'Error';
    return `${status}${name}`;
}

/** How long this engine's answered calls usually take; sets when a race starts. */
export interface Pace {
    typicalMs: number;
}

function hedgeDelay(pace: Pace): number {
    return Math.max(HEDGE_AFTER_MS, pace.typicalMs * HEDGE_TYPICAL_FACTOR);
}

/**
 * Runs a model call over the model list. A model that fails in a way another
 * could avoid (busy, timed out, unusable JSON) hands over to the next one at
 * once; a model still silent after `hedgeDelay(pace)` gets the next one raced
 * against it, and whichever answers first wins (the other is aborted). With a
 * single model (Anthropic, OpenAI) this is one call with a timeout.
 */
export function withFallback<T>(models: readonly NamedModel[], runSignal: AbortSignal, events: EngineEvents, label: string, call: Call<T>, pace: Pace, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const attempts: AbortController[] = [];
        let nextIndex = 0;
        let running = 0;
        let isSettled = false;
        let lastError: unknown = new Error('No model is configured.');
        const settle = () => {
            isSettled = true;
            clearTimeout(hedgeTimer);
            for (const attempt of attempts) attempt.abort();
        };
        const launch = (): boolean => {
            if (isSettled || nextIndex >= models.length) return false;
            const named = models[nextIndex++];
            const attempt = new AbortController();
            attempts.push(attempt);
            running += 1;
            const started = Date.now();
            events.modelCall(label, named.id);
            call(named.model, AbortSignal.any([runSignal, attempt.signal, AbortSignal.timeout(timeoutMs)])).then((result) => {
                running -= 1;
                if (isSettled) {
                    events.modelDone(label, named.id, Date.now() - started, 0, 'cancelled');
                    return;
                }
                const elapsed = Date.now() - started;
                pace.typicalMs = pace.typicalMs === 0 ? elapsed : pace.typicalMs * (1 - TYPICAL_SMOOTHING) + elapsed * TYPICAL_SMOOTHING;
                events.modelDone(label, named.id, elapsed, tokensOf(result), 'answered');
                settle();
                resolve(result);
            }, (error: unknown) => {
                running -= 1;
                events.modelDone(label, named.id, Date.now() - started, 0, isSettled ? 'cancelled' : 'failed');
                if (isSettled) return;
                lastError = error;
                if (!canAnotherModelHelp(error, runSignal)) {
                    settle();
                    reject(error);
                    return;
                }
                const hasNext = launch();
                events.warn(`${named.id} failed (${shortError(error)}) after ${((Date.now() - started) / 1000).toFixed(1)} s${hasNext ? ' — trying the next model' : ''}`);
                if (!hasNext && running === 0) {
                    settle();
                    reject(lastError);
                }
            });
            return true;
        };
        const hedgeTimer = setTimeout(() => {
            if (isSettled || nextIndex >= models.length) return;
            events.info(`${label}: ${models[0].id} is slow, racing ${models[nextIndex].id} against it`);
            launch();
        }, hedgeDelay(pace));
        launch();
    });
}

/** Splits `items` into at most `parts` batches of near-equal size, none smaller than `minSize` (unless there are fewer items). */
export function toBatches<T>(items: readonly T[], parts: number, minSize: number): T[][] {
    const count = Math.max(1, Math.min(parts, Math.floor(items.length / minSize)));
    const size = Math.ceil(items.length / count);
    const batches: T[][] = [];
    for (let start = 0; start < items.length; start += size) batches.push(items.slice(start, start + size));
    return batches;
}

/** The answers of the batches that succeeded; throws only when every batch failed. */
export async function settleBatches<T>(calls: readonly Promise<T>[], events: EngineEvents, what: string): Promise<T[]> {
    const results = await Promise.allSettled(calls);
    const answered = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const failure = results.find((result) => result.status === 'rejected');
    if (answered.length === 0 && failure) throw failure.reason;
    if (failure) events.warn(`${results.length - answered.length} of ${results.length} ${what} batches failed; carrying on with the rest`);
    return answered;
}

/** Interleaves lists (a1, b1, c1, a2, …) so a merged feed alternates between batches. */
export function interleave<T>(lists: readonly (readonly T[])[]): T[] {
    const merged: T[] = [];
    const longest = Math.max(0, ...lists.map((list) => list.length));
    for (let index = 0; index < longest; index++) {
        for (const list of lists) if (index < list.length) merged.push(list[index]);
    }
    return merged;
}

/** "Writing the round (2/3)" for one of several parallel batches, the plain label otherwise. */
export function batchLabel(label: string, index: number, count: number): string {
    return count > 1 ? `${label} (${index + 1}/${count})` : label;
}
