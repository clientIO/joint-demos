import { useEffect, useRef, useState } from 'react';
import { ChevronUp, Eraser } from 'lucide-react';
import type { MonitorLevel } from '@/store/monitor-slice';
import { monitorActions } from '@/store/monitor-slice';
import { useAppDispatch, useAppSelector } from '@/store/store';
import { plural } from '@/features/plural';

const LEVEL_DOT: Readonly<Record<MonitorLevel, string>> = {
    info: 'bg-line-strong',
    model: 'bg-kind-person',
    warn: 'bg-warn',
    ok: 'bg-pass',
};

/** Seconds since a timestamp, ticking once a second while the step is open. */
function useElapsedSeconds(since: number | null): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (since === null) return;
        // The first tick may read a stale `now`; the clamp below shows 0 until it lands.
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [since]);
    return since === null ? 0 : Math.max(0, Math.round((now - since) / 1000));
}

function formatTime(at: number): string {
    return new Date(at).toLocaleTimeString(undefined, { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/**
 * The simulation monitor: a quiet strip above the canvas edge that always shows
 * the latest event and a live timer for the step in flight, and unfolds into
 * the full event log. Modelled on MiroFish's console, without the terminal costume.
 */
export function SimulationMonitor() {
    const dispatch = useAppDispatch();
    const entries = useAppSelector((state) => state.monitor.entries);
    const isOpen = useAppSelector((state) => state.monitor.isOpen);
    const stepStartedAt = useAppSelector((state) => state.monitor.stepStartedAt);
    const stepLabel = useAppSelector((state) => state.monitor.stepLabel);
    const inFlight = useAppSelector((state) => state.monitor.inFlight);
    const tokens = useAppSelector((state) => state.monitor.tokens);
    const modelCalls = useAppSelector((state) => state.monitor.modelCalls);
    const elapsed = useElapsedSeconds(stepStartedAt);
    const listRef = useRef<HTMLOListElement>(null);
    const last = entries[entries.length - 1];

    // Follow the newest line while the log is open.
    useEffect(() => {
        if (isOpen) listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    }, [isOpen, entries.length]);

    if (!last && stepStartedAt === null) return null;

    // The footer of the output panel: one line always, the log on demand.
    return (
        <section className="shrink-0 border-t border-line bg-surface-2/60" aria-label="Simulation monitor">
            <div className="w-full">
                <button
                    type="button"
                    className="pressable flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left lg:min-h-0"
                    aria-expanded={isOpen}
                    aria-controls="simulation-monitor-log"
                    onClick={() => dispatch(monitorActions.toggled())}
                >
                    {stepStartedAt !== null ? (
                        <span className="relative flex size-2 shrink-0" aria-hidden="true"><span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" /><span className="relative size-2 rounded-full bg-accent" /></span>
                    ) : (
                        <span className={`size-2 shrink-0 rounded-full ${last ? LEVEL_DOT[last.level] : 'bg-line-strong'}`} aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">
                        {stepStartedAt !== null ? `${stepLabel}${inFlight > 1 ? ` · ${inFlight} calls in parallel` : ''}` : last?.text}
                    </span>
                    {stepStartedAt !== null ? <span className="shrink-0 text-[12px] tabular-nums text-muted" aria-live="off">{elapsed}s</span> : null}
                    <span className="shrink-0 text-[11px] text-muted">{entries.length}</span>
                    <ChevronUp className={`size-4 shrink-0 text-muted transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                <div id="simulation-monitor-log" className="monitor-fold" data-open={isOpen || undefined}>
                    <div className="min-h-0">
                        <div className="flex items-center justify-between border-t border-line px-3 py-1.5 max-lg:py-0">
                            <span className="text-[11.5px] font-medium text-muted">Monitor{modelCalls > 0 ? ` · ${plural(modelCalls, 'model call')} · ${tokens.toLocaleString()} tokens` : ''}</span>
                            <button type="button" className="pressable flex items-center gap-1 rounded-full px-3 py-0.5 text-[11.5px] max-lg:min-h-11 text-muted hover:bg-surface-2 hover:text-ink" onClick={() => dispatch(monitorActions.cleared())}>
                                <Eraser className="size-3" aria-hidden="true" /> Clear
                            </button>
                        </div>
                        <ol ref={listRef} className="max-h-[40vh] overflow-y-auto px-3 pt-1 pb-2 [mask-image:linear-gradient(to_bottom,transparent,#000_12px)]" aria-live="polite" aria-relevant="additions">
                            {entries.map((entry) => (
                                <li key={entry.id} className="flex items-baseline gap-2 py-0.5 text-[12px] leading-snug">
                                    <span className="shrink-0 tabular-nums text-muted">{formatTime(entry.at)}</span>
                                    <span className={`mt-1.5 size-1.5 shrink-0 self-start rounded-full ${LEVEL_DOT[entry.level]}`} aria-hidden="true" />
                                    <span className={entry.level === 'warn' ? 'text-warn' : 'text-ink-2'}>{entry.text}</span>
                                </li>
                            ))}
                        </ol>
                    </div>
                </div>
            </div>
        </section>
    );
}
