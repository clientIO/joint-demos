import type { RoundContext, RoundResult } from './types';

/** A round's engine call, started ahead of time while the previous round animates. */
interface PendingRound {
    readonly round: number;
    /** Breaking news this call was asked with; a restart carries it over. */
    readonly events: readonly string[];
    readonly request: Promise<RoundResult>;
    readonly controller: AbortController;
}

interface PrefetcherOptions {
    /** The run's signal: stopping the run stops the call in flight. */
    readonly signal: AbortSignal;
    readonly runRound: (context: RoundContext) => Promise<RoundResult>;
    /** The context a round is asked with, read when its call starts (so it sees the latest world). */
    readonly contextFor: (round: number, injectedEvents: readonly string[], signal: AbortSignal) => RoundContext;
    /** Breaking news queued since the last call started; taking it empties the queue. */
    readonly takeInjected: () => readonly string[];
}

/** Starts round calls ahead of time and answers for the one in flight. */
export interface RoundPrefetcher {
    /** Starts the call for `round` (with any queued breaking news). */
    readonly start: (round: number) => void;
    /** There is no next round: nothing is in flight any more. */
    readonly finish: () => void;
    /** The in-flight round's answer; follows a restart instead of failing on the aborted call. */
    readonly take: () => Promise<RoundResult>;
    /**
     * Breaking news arrived while the next round's call was already running:
     * asks it again with the news. Returns the round asked again, if any.
     */
    readonly restart: () => number | null;
}

/**
 * The run animates a round's posts after its answer arrives, so the next
 * round's call can start right away and the animation hides the model's
 * latency. The catch is breaking news: it must reach the next round not yet
 * on screen, so a call already in flight is asked again when news arrives.
 */
export function createRoundPrefetcher({ signal, runRound, contextFor, takeInjected }: PrefetcherOptions): RoundPrefetcher {
    let pending: PendingRound | null = null;

    const start = (round: number) => {
        const controller = new AbortController();
        const events = [...(pending?.round === round ? pending.events : []), ...takeInjected()];
        const request = runRound(contextFor(round, events, AbortSignal.any([signal, controller.signal])));
        // Awaited later; until then a rejection (a stopped or restarted call) must not surface as unhandled.
        request.catch(() => undefined);
        pending = { round, events, request, controller };
    };

    return {
        start,
        finish: () => {
            pending = null;
        },
        take: async() => {
            for (;;) {
                const current = pending;
                if (!current) throw new Error('No round in flight.');
                try {
                    return await current.request;
                } catch (error) {
                    // Only a restart (a newer call for the same round) is followed; anything else is real.
                    if (pending === current || signal.aborted) throw error;
                }
            }
        },
        restart: () => {
            if (!pending) return null;
            pending.controller.abort();
            start(pending.round);
            return pending.round;
        },
    };
}
