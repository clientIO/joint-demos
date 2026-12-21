import { useState } from 'react';
import { Play } from 'lucide-react';
import { SCENARIOS } from '@/features/engine/scenarios';
import { INPUT_LIMITS } from '@/features/llm/models';
import { ToolChips } from './tool-chips';
import { RangeField } from './range-field';
import { loadSavedWorld } from '@/features/persistence';
import { FolderOpen, History } from 'lucide-react';
import { simulationActions } from '@/store/simulation-slice';
import { settingsActions } from '@/store/settings-slice';
import { MIN_ENTITIES_LIMIT, MIN_RELATIONS_LIMIT } from '@/features/engine/connections';
import { useAppDispatch, useAppSelector } from '@/store/store';
import { messageOf } from '@/features/errors';
import type { SeedPanelProps } from './seed-panel';

const MIN_ROUNDS = 2;
const MAX_ROUNDS = 8;

/** "6:13 PM" for a save made today, "Oct 14, 6:13 PM" otherwise: short enough for one line. */
function formatSavedAt(savedAt: number): string {
    const date = new Date(savedAt);
    const isToday = date.toDateString() === new Date().toDateString();
    return date.toLocaleString(undefined, isToday ? { timeStyle: 'short' } : { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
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

export function Composer({ onRun, onRestore, onOpenWorldFile }: Pick<SeedPanelProps, 'onRun' | 'onRestore' | 'onOpenWorldFile'>) {
    const [saved] = useState(loadSavedWorld);
    const [fileError, setFileError] = useState<string | null>(null);
    const dispatch = useAppDispatch();
    const seed = useAppSelector((state) => state.simulation.seed);
    const question = useAppSelector((state) => state.simulation.question);
    const totalRounds = useAppSelector((state) => state.simulation.totalRounds);
    const minRelations = useAppSelector((state) => state.settings.minRelations);
    const minEntities = useAppSelector((state) => state.settings.minEntities);
    const error = useAppSelector((state) => state.simulation.error);
    const canRun = seed.trim().length > 40 && question.trim().length > 8;
    const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-relaxed text-ink outline-none placeholder:text-muted focus-visible:border-line-strong';
    return (
        <div className="flex flex-1 shrink-0 flex-col gap-4">
            <ScenarioPicker />
            <label className="flex flex-1 flex-col gap-1">
                <span className="text-[11.5px] font-medium text-muted">Your story</span>
                <textarea
                    id="seed-story"
                    name="seed-story"
                    className={`${field} min-h-[104px] flex-1 resize-none`}
                    placeholder="Paste a news story, a policy draft, the first chapters of a novel…"
                    value={seed}
                    onChange={(event) => dispatch(simulationActions.setSeed(event.target.value))}
                />
            </label>
            <label className="flex flex-col gap-1">
                <span className="text-[11.5px] font-medium text-muted">What should the swarm figure out?</span>
                <input id="seed-question" name="seed-question" className={field} maxLength={INPUT_LIMITS.question} placeholder="Will the council pass the charge in October?" value={question} onChange={(event) => dispatch(simulationActions.setQuestion(event.target.value))} />
            </label>
            <RangeField id="seed-rounds" label="Rounds of debate" hint="How many rounds the swarm debates." min={MIN_ROUNDS} max={MAX_ROUNDS} value={totalRounds} onChange={(rounds) => dispatch(simulationActions.setTotalRounds(rounds))} />
            <RangeField id="seed-nodes" label="Nodes at least" hint="Further actors from the story, then the members of the public it implies, until the world has this many nodes." min={MIN_ENTITIES_LIMIT.min} max={MIN_ENTITIES_LIMIT.max} step={MIN_ENTITIES_LIMIT.step} value={minEntities} onChange={(nodes) => dispatch(settingsActions.minEntitiesChanged(nodes))} />
            <RangeField id="seed-ties" label="Ties at least" hint="The model is asked for at least this many ties; a sparser map is topped up from the story." min={MIN_RELATIONS_LIMIT.min} max={MIN_RELATIONS_LIMIT.max} step={MIN_RELATIONS_LIMIT.step} value={minRelations} onChange={(ties) => dispatch(settingsActions.minRelationsChanged(ties))} />
            <ToolChips />
            {error ? <p role="alert" className="rounded-lg bg-accent-soft px-3 py-2 text-[12.5px] text-accent-ink">{error}</p> : null}
            {/* The primary action stays in reach while the composer scrolls (it grew with the tools). */}
            <div className="sticky bottom-0 z-10 -mx-4 -mb-2 bg-linear-to-t from-paper from-75% to-transparent px-4 pt-4 pb-2">
                <button
                    type="button"
                    disabled={!canRun}
                    className="pressable flex h-12 w-full items-center justify-center gap-2 rounded-full bg-accent-fill text-[14px] font-semibold text-white hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 lg:h-10"
                    onClick={onRun}
                >
                    <Play className="size-4 fill-current" aria-hidden="true" /> Run the swarm
                </button>
            </div>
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
                        onOpenWorldFile(file).catch((error: unknown) => setFileError(messageOf(error)));
                    }}
                />
            </label>
            {fileError ? <p role="alert" className="text-[12px] text-accent-ink">{fileError}</p> : null}
        </div>
    );
}
