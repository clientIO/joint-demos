import { useState } from 'react';
import { RotateCcw, Zap } from 'lucide-react';
import { INPUT_LIMITS } from '@/features/llm/models';
import { KeepGoing } from './keep-going';
import { useAppSelector } from '@/store/store';
import type { SeedPanelProps } from './seed-panel';

/** The mood strip shows the latest rounds only: a world asked several questions runs to many rounds. */
const MAX_MOOD_BARS = 8;

export function RunStatus({ onReset, onInject, onAskQuestion, onContinue, onPreviewInformation, onApplyInformation }: Omit<SeedPanelProps, 'onRun'>) {
    const phase = useAppSelector((state) => state.simulation.phase);
    const status = useAppSelector((state) => state.simulation.status);
    const question = useAppSelector((state) => state.simulation.question);
    const currentRound = useAppSelector((state) => state.simulation.currentRound);
    const totalRounds = useAppSelector((state) => state.simulation.totalRounds);
    const rounds = useAppSelector((state) => state.simulation.rounds);
    const agentCount = useAppSelector((state) => state.simulation.agents.length);
    const postCount = useAppSelector((state) => state.simulation.posts.length);
    const error = useAppSelector((state) => state.simulation.error);
    const isWaitingOnModel = useAppSelector((state) => state.settings.provider !== 'offline' && (state.simulation.phase === 'researching' || state.simulation.phase === 'extracting' || state.simulation.phase === 'casting' || state.simulation.phase === 'reporting'));
    const [headline, setHeadline] = useState('');
    const [queued, setQueued] = useState<readonly { readonly round: number; readonly text: string }[]>([]);
    // A headline lands at the start of the next round, so the last round has no next round to land in.
    const isSimulating = phase === 'simulating' && currentRound < totalRounds;
    const isFinished = phase === 'done' || phase === 'error' || phase === 'stopped';
    const progress = phase === 'done' ? 1 : Math.min(1, (currentRound - (isSimulating ? 1 : 0)) / Math.max(1, totalRounds));

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
            <div>
                <p className="text-[11.5px] font-medium text-muted">Question</p>
                <p className="text-[14px] leading-snug font-medium">{question}</p>
            </div>
            <div>
                {/* The counts never wrap: a long status takes the extra lines on its own. */}
                <div className="mb-1.5 flex items-start justify-between gap-3 text-[12px]">
                    <span className="min-w-0 font-medium text-ink-2">{status}</span>
                    <span className="shrink-0 whitespace-nowrap tabular-nums text-muted">{agentCount} agents · {postCount} posts</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Simulation progress">
                    <div className="h-full origin-left bg-ink transition-transform duration-500 ease-out" style={{ transform: `scaleX(${progress})` }} />
                </div>
                {isWaitingOnModel ? <p className="mt-1.5 text-[11.5px] text-muted">The model is thinking: a step can take 10–30 s.</p> : null}
            </div>
            {rounds.length > 0 ? (
                <div>
                    <p className="mb-1.5 text-[11.5px] font-medium text-muted">Swarm mood by round</p>
                    <ol className="flex items-end gap-1" aria-label="Mood per round, negative is against, positive is for">
                        {Array.from({ length: totalRounds }, (_, index) => ({ round: rounds[index], index })).slice(-MAX_MOOD_BARS).map(({ round, index }) => {
                            const mood = round?.mood ?? 0;
                            const color = mood > 0.08 ? 'var(--stance-for)' : mood < -0.08 ? 'var(--stance-against)' : 'var(--stance-neutral)';
                            return (
                                <li key={index} className="flex flex-1 flex-col items-center gap-1" title={round ? `Round ${round.index}: ${round.headline}` : `Round ${index + 1}`}>
                                    <span className="text-[11px] tabular-nums text-muted">{round ? `${mood >= 0 ? '+' : '\u2212'}${Math.abs(mood).toFixed(2)}` : '\u00b7'}</span>
                                    <span className="relative block h-9 w-full">
                                        <span className="absolute inset-x-0 top-1/2 h-px bg-line" aria-hidden="true" />
                                        {round ? (
                                            <span className="absolute inset-x-1 rounded-sm transition-all duration-500" style={{ background: color, top: mood >= 0 ? `${50 - Math.abs(mood) * 48}%` : '50%', height: `${Math.max(4, Math.abs(mood) * 48)}%` }} />
                                        ) : null}
                                    </span>
                                    <span className="text-[11px] text-muted">R{index + 1}</span>
                                </li>
                            );
                        })}
                    </ol>
                    {rounds.length > 0 ? <p className="mt-1 text-[12px] leading-snug text-muted">R{rounds[rounds.length - 1].index}: {rounds[rounds.length - 1].headline}</p> : null}
                </div>
            ) : null}
            {isSimulating ? (
                <form
                    className="flex flex-col gap-1.5"
                    onSubmit={(event) => {
                        event.preventDefault();
                        const text = headline.trim();
                        setHeadline('');
                        // A double submit (or the same news twice) reaches the agents once.
                        if (!text || queued.some((item) => item.text === text && item.round > currentRound)) return;
                        onInject(text);
                        setQueued((previous) => [...previous, { round: currentRound + 1, text }]);
                    }}
                >
                    <label className="text-[11.5px] font-medium text-muted" htmlFor="inject">Inject a headline (every agent sees it next round)</label>
                    <div className="flex gap-1.5">
                        <input id="inject" className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-muted focus-visible:border-line-strong" maxLength={INPUT_LIMITS.headline} placeholder="Breaking: a headline every agent will see" value={headline} onChange={(event) => setHeadline(event.target.value)} />
                        <button type="submit" className="pressable grid size-11 shrink-0 place-items-center rounded-lg bg-ink lg:size-9 text-paper hover:opacity-90" aria-label="Inject headline" disabled={!headline.trim()}><Zap className="size-4" /></button>
                    </div>
                    {queued.length > 0 ? (
                        <ul className="flex flex-col gap-1" aria-live="polite">
                            {queued.map((item) => (
                                <li key={`${item.round}-${item.text}`} className="truncate rounded-md bg-surface-2 px-2.5 py-1 text-[12px] text-ink-2">
                                    <span className="font-medium">{item.round <= currentRound ? `Landed in round ${item.round}` : `Queued for round ${item.round}`}:</span> {item.text}
                                </li>
                            ))}
                        </ul>
                    ) : null}
                </form>
            ) : null}
            {phase === 'stopped' ? <p role="status" className="rounded-lg bg-surface-2 px-3 py-2 text-[12.5px] text-ink-2">{status}. The world and the feed are kept.</p> : null}
            {error && phase === 'error' ? <p role="alert" className="rounded-lg bg-accent-soft px-3 py-2 text-[12.5px] text-accent-ink">{error}</p> : null}
            {isFinished && agentCount > 0 ? (
                <div className="animate-rise border-t border-line pt-4">
                    <KeepGoing onAskQuestion={onAskQuestion} onContinue={onContinue} onPreviewInformation={onPreviewInformation} onApplyInformation={onApplyInformation} />
                </div>
            ) : null}
            <div className="mt-auto pt-2">
                {isFinished ? (
                    <button type="button" className="pressable flex h-11 w-full items-center justify-center gap-2 rounded-full border lg:h-10 border-line bg-surface text-[13.5px] font-medium hover:border-line-strong" onClick={onReset}>
                        <RotateCcw className="size-4" aria-hidden="true" /> New world
                    </button>
                ) : null}
            </div>
        </div>
    );
}
