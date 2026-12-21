import { useState } from 'react';
import { Play, RotateCcw, Zap } from 'lucide-react';
import { SCENARIOS } from '@/features/engine/scenarios';
import { INPUT_LIMITS } from '@/features/llm/models';
import type { WorldDelta } from '@/features/engine/types';
import { KeepGoing } from './keep-going';
import { loadSavedWorld } from '@/features/persistence';
import { FolderOpen, History } from 'lucide-react';
import { simulationActions } from '@/store/simulation-slice';
import { useAppDispatch, useAppSelector } from '@/store/store';

const MIN_ROUNDS = 2;
const MAX_ROUNDS = 8;

interface SeedPanelProps {
    readonly onRun: () => void;
    readonly onReset: () => void;
    readonly onInject: (headline: string) => void;
    readonly onAskQuestion: (question: string, rounds: number) => void;
    readonly onContinue: (rounds: number) => void;
    readonly onPreviewInformation: (text: string) => Promise<WorldDelta>;
    readonly onApplyInformation: (text: string, delta: WorldDelta) => Promise<void>;
    readonly onRestore: () => void;
    readonly onOpenWorldFile: (file: File) => Promise<void>;
}

function ScenarioPicker() {
    const dispatch = useAppDispatch();
    const seed = useAppSelector((state) => state.simulation.seed);
    return (
        <div className="flex flex-col gap-1.5" role="group" aria-label="Bundled scenarios (all names are fictional)">
            {SCENARIOS.map((scenario) => {
                const isActive = seed === scenario.seed;
                return (
                    <button
                        key={scenario.id}
                        type="button"
                        aria-pressed={isActive}
                        className={`pressable rounded-lg border px-3 py-2 text-left ${isActive ? 'border-ink bg-surface-2' : 'border-line bg-surface hover:border-line-strong'}`}
                        onClick={() => {
                            dispatch(simulationActions.setSeed(scenario.seed));
                            dispatch(simulationActions.setQuestion(scenario.question));
                        }}
                    >
                        <span className="block text-[13px] font-medium">{scenario.title}</span>
                        <span className="block text-[12px] text-muted">{scenario.tagline}</span>
                    </button>
                );
            })}
        </div>
    );
}

function Composer({ onRun, onRestore, onOpenWorldFile }: Pick<SeedPanelProps, 'onRun' | 'onRestore' | 'onOpenWorldFile'>) {
    const [saved] = useState(loadSavedWorld);
    const [fileError, setFileError] = useState<string | null>(null);
    const dispatch = useAppDispatch();
    const seed = useAppSelector((state) => state.simulation.seed);
    const question = useAppSelector((state) => state.simulation.question);
    const totalRounds = useAppSelector((state) => state.simulation.totalRounds);
    const error = useAppSelector((state) => state.simulation.error);
    const canRun = seed.trim().length > 40 && question.trim().length > 8;
    const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-relaxed text-ink outline-none placeholder:text-muted focus-visible:border-accent';
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
            <ScenarioPicker />
            <label className="flex min-h-0 flex-1 flex-col gap-1">
                <span className="text-[11.5px] font-medium text-muted">Your story</span>
                <textarea
                    id="seed-story"
                    name="seed-story"
                    className={`${field} min-h-[140px] flex-1 resize-none`}
                    placeholder="Paste a news story, a policy draft, the first chapters of a novel…"
                    value={seed}
                    onChange={(event) => dispatch(simulationActions.setSeed(event.target.value))}
                />
            </label>
            <label className="flex flex-col gap-1">
                <span className="text-[11.5px] font-medium text-muted">What should the swarm figure out?</span>
                <input id="seed-question" name="seed-question" className={field} maxLength={INPUT_LIMITS.question} placeholder="Will the council pass the charge in October?" value={question} onChange={(event) => dispatch(simulationActions.setQuestion(event.target.value))} />
            </label>
            <label className="flex min-h-11 items-center gap-3 lg:min-h-0">
                <span className="text-[11.5px] font-medium text-muted">Rounds of debate</span>
                <input id="seed-rounds" name="seed-rounds" type="range" min={MIN_ROUNDS} max={MAX_ROUNDS} value={totalRounds} className="flex-1 accent-(--accent)" onChange={(event) => dispatch(simulationActions.setTotalRounds(Number(event.target.value)))} />
                <span className="w-5 text-right text-[13px] tabular-nums">{totalRounds}</span>
            </label>
            {error ? <p role="alert" className="rounded-lg bg-accent-soft px-3 py-2 text-[12.5px] text-accent-ink">{error}</p> : null}
            <button
                type="button"
                disabled={!canRun}
                className="pressable flex h-12 items-center justify-center gap-2 rounded-full bg-accent-fill lg:h-10 text-[14px] font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                onClick={onRun}
            >
                <Play className="size-4 fill-current" aria-hidden="true" /> Run the swarm
            </button>
            {saved ? (
                <button type="button" className="pressable flex h-11 min-w-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[12.5px] font-medium hover:border-line-strong lg:h-9" onClick={onRestore}>
                    <History className="size-3.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate text-left">Resume last world</span>
                    <time className="shrink-0 font-normal tabular-nums text-muted" dateTime={new Date(saved.savedAt).toISOString()}>{formatSavedAt(saved.savedAt)}</time>
                </button>
            ) : null}
            <label className="pressable flex h-11 cursor-pointer items-center justify-center gap-2 rounded-full text-[12.5px] lg:h-9 font-medium text-ink-2 hover:bg-surface-2 hover:text-ink focus-within:outline-2 focus-within:outline-accent">
                <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" /> Open a saved world file
                <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = '';
                        if (!file) return;
                        setFileError(null);
                        onOpenWorldFile(file).catch((error: unknown) => setFileError(error instanceof Error ? error.message : String(error)));
                    }}
                />
            </label>
            {fileError ? <p role="alert" className="text-[12px] text-accent-ink">{fileError}</p> : null}
        </div>
    );
}

function RunStatus({ onReset, onInject, onAskQuestion, onContinue, onPreviewInformation, onApplyInformation }: Omit<SeedPanelProps, 'onRun'>) {
    const phase = useAppSelector((state) => state.simulation.phase);
    const status = useAppSelector((state) => state.simulation.status);
    const question = useAppSelector((state) => state.simulation.question);
    const currentRound = useAppSelector((state) => state.simulation.currentRound);
    const totalRounds = useAppSelector((state) => state.simulation.totalRounds);
    const rounds = useAppSelector((state) => state.simulation.rounds);
    const agentCount = useAppSelector((state) => state.simulation.agents.length);
    const postCount = useAppSelector((state) => state.simulation.posts.length);
    const error = useAppSelector((state) => state.simulation.error);
    const isWaitingOnModel = useAppSelector((state) => state.settings.provider !== 'offline' && (state.simulation.phase === 'extracting' || state.simulation.phase === 'casting' || state.simulation.phase === 'reporting'));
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
                <div className="mb-1 flex items-baseline justify-between text-[12px]">
                    <span className="font-medium text-ink-2">{status}{isWaitingOnModel ? ': the model is thinking, free models can take 10–30 s per step' : ''}</span>
                    <span className="tabular-nums text-muted">{agentCount} agents · {postCount} posts</span>
                </div>
                <div className="h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} aria-label="Simulation progress">
                    <div className="h-full origin-left bg-ink transition-transform duration-500 ease-out" style={{ transform: `scaleX(${progress})` }} />
                </div>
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
                                    <span className="text-[10.5px] tabular-nums text-muted">{round ? `${mood >= 0 ? '+' : '\u2212'}${Math.abs(mood).toFixed(2)}` : '\u00b7'}</span>
                                    <span className="relative block h-12 w-full">
                                        <span className="absolute inset-x-0 top-1/2 h-px bg-line" aria-hidden="true" />
                                        {round ? (
                                            <span className="absolute inset-x-1 rounded-sm transition-all duration-500" style={{ background: color, top: mood >= 0 ? `${50 - Math.abs(mood) * 48}%` : '50%', height: `${Math.max(4, Math.abs(mood) * 48)}%` }} />
                                        ) : null}
                                    </span>
                                    <span className="text-[10.5px] text-muted">R{index + 1}</span>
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
                        if (!headline.trim()) return;
                        onInject(headline.trim());
                        setQueued((previous) => [...previous, { round: currentRound + 1, text: headline.trim() }]);
                        setHeadline('');
                    }}
                >
                    <label className="text-[11.5px] font-medium text-muted" htmlFor="inject">Inject a headline (every agent sees it next round)</label>
                    <div className="flex gap-1.5">
                        <input id="inject" className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] outline-none placeholder:text-muted focus-visible:border-accent" maxLength={INPUT_LIMITS.headline} placeholder="Breaking: the tender collapses" value={headline} onChange={(event) => setHeadline(event.target.value)} />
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

/** The mood strip shows the latest rounds only: a world asked several questions runs to many rounds. */
const MAX_MOOD_BARS = 8;

/** Left column: compose a world before a run; watch it and inject events during one. */
/** "6:13 PM" for a save made today, "Oct 14, 6:13 PM" otherwise: short enough for one line. */
function formatSavedAt(savedAt: number): string {
    const date = new Date(savedAt);
    const isToday = date.toDateString() === new Date().toDateString();
    return date.toLocaleString(undefined, isToday ? { timeStyle: 'short' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function SeedPanel(props: SeedPanelProps) {
    const isIdle = useAppSelector((state) => state.simulation.phase === 'idle');
    return (
        <aside className="flex h-full w-full flex-col gap-4 overflow-y-auto border-r border-line bg-paper p-4" aria-label="Seed and run controls">
            {isIdle ? <Composer onRun={props.onRun} onRestore={props.onRestore} onOpenWorldFile={props.onOpenWorldFile} /> : <RunStatus {...props} />}
        </aside>
    );
}
