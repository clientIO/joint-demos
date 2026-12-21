import { describe, expect, it } from 'vitest';
import { createRoundPrefetcher } from './round-prefetcher';
import type { RoundContext, RoundResult } from './types';

/** A fake engine: each call resolves when told to, and rejects when its signal aborts. */
function fakeEngine() {
    const calls: { readonly context: RoundContext; readonly resolve: (result: RoundResult) => void }[] = [];
    const runRound = (context: RoundContext) => new Promise<RoundResult>((resolve, reject) => {
        calls.push({ context, resolve });
        context.signal.addEventListener('abort', () => reject(context.signal.reason), { once: true });
    });
    return { calls, runRound };
}

const result = (round: number): RoundResult => ({ posts: [], newRelations: [], stances: {}, summary: { index: round, headline: `round ${round}`, mood: 0 }});

function setup() {
    const run = new AbortController();
    const queue: string[] = [];
    const engine = fakeEngine();
    const prefetcher = createRoundPrefetcher({
        signal: run.signal,
        runRound: engine.runRound,
        takeInjected: () => queue.splice(0),
        contextFor: (round, injectedEvents, signal) => ({ round, totalRounds: 3, question: 'q', seed: 's', graph: { entities: [], relations: [] }, agents: [], posts: [], injectedEvents, signal }),
    });
    return { run, queue, engine, prefetcher };
}

describe('round prefetcher', () => {
    it('asks an in-flight round again when breaking news arrives, keeping earlier news', async() => {
        const { queue, engine, prefetcher } = setup();
        queue.push('first news');
        prefetcher.start(2);
        const answer = prefetcher.take();

        queue.push('second news');
        expect(prefetcher.restart()).toBe(2);

        expect(engine.calls).toHaveLength(2);
        expect(engine.calls[0].context.signal.aborted).toBe(true);
        expect(engine.calls[1].context.injectedEvents).toEqual(['first news', 'second news']);
        engine.calls[1].resolve(result(2));
        // The take that started before the restart follows it to the new answer.
        await expect(answer).resolves.toMatchObject({ summary: { index: 2 }});
    });

    it('does nothing on news when no round is in flight', () => {
        const { prefetcher, engine } = setup();
        prefetcher.start(1);
        prefetcher.finish();
        expect(prefetcher.restart()).toBeNull();
        expect(engine.calls).toHaveLength(1);
    });

    it('fails when the run is stopped', async() => {
        const { run, prefetcher } = setup();
        prefetcher.start(1);
        const answer = prefetcher.take();
        run.abort(new DOMException('Simulation stopped.', 'AbortError'));
        await expect(answer).rejects.toMatchObject({ name: 'AbortError' });
    });
});
