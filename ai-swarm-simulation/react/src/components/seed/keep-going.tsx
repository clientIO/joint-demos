import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, MessageCircleQuestion, Plus, Sparkles, X } from 'lucide-react';
import type { WorldDelta } from '@/features/engine/types';
import { INPUT_LIMITS } from '@/features/llm/models';
import { stanceBucket, type Stance } from '@/features/model';
import { shallowEqual } from 'react-redux';
import { useAppSelector } from '@/store/store';
import { cellsSelectors } from '@/store/cells-slice';
import { messageOf } from '@/features/errors';
import { plural } from '@/features/plural';

const MIN_ROUNDS = 1;
const MAX_ROUNDS = 6;
const DEFAULT_MORE_ROUNDS = 2;

interface KeepGoingProps {
    readonly onAskQuestion: (question: string, rounds: number) => void;
    readonly onContinue: (rounds: number) => void;
    readonly onPreviewInformation: (text: string) => Promise<WorldDelta>;
    readonly onApplyInformation: (text: string, delta: WorldDelta) => Promise<void>;
}

type PreviewState =
    | { readonly kind: 'idle' }
    | { readonly kind: 'loading' }
    | { readonly kind: 'ready'; readonly delta: WorldDelta; readonly text: string }
    | { readonly kind: 'error'; readonly message: string };

const field = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-[13px] leading-relaxed text-ink outline-none placeholder:text-muted focus-visible:border-line-strong';
const ghostButton = 'pressable flex h-11 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-[13px] font-medium hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-40 lg:h-9';
// Disabled reads as quiet (no grey disc louder than the enabled actions around it).
const solidButton = 'pressable flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-3.5 text-[13px] font-medium text-paper hover:opacity-90 disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-transparent disabled:text-muted lg:h-9';

function formatStance(stance: Stance): string {
    return `${stance >= 0 ? '+' : '−'}${Math.abs(stance).toFixed(2)}`;
}

/** The diff a merge would make, grouped: births, changed positions, new ties. */
function DeltaPreview({ delta, previous }: { readonly delta: WorldDelta; readonly previous: ReadonlyMap<string, Stance> }) {
    const endpointIds = delta.newRelations.flatMap((relation) => [relation.source, relation.target]);
    // Only the names the preview shows, compared as strings: the cells mirror changes on every layout frame.
    const endpointNames = useAppSelector((state) => endpointIds.map((id) => {
        const cell = cellsSelectors.selectById(state.cells, id);
        return cell?.type === 'element' ? cell.data.name : undefined;
    }), shallowEqual);
    const nameOf = (id: string) => endpointNames[endpointIds.indexOf(id)] ?? delta.newEntities.find((entity) => entity.id === id)?.name ?? id;
    const isEmpty = delta.newEntities.length + delta.updatedEntities.length + delta.newRelations.length === 0;
    if (isEmpty) return <p className="text-[12.5px] text-muted">Nothing in that text changes the world: no known or new actors were found.</p>;
    const row = 'flex items-start gap-2 text-[12.5px] leading-snug';
    return (
        <ul className="flex flex-col gap-1.5">
            {delta.newEntities.map((entity) => (
                <li key={`new-${entity.id}`} className={row}>
                    <span className="mt-0.5 shrink-0 rounded-full bg-pass/15 px-1.5 text-[10.5px] font-semibold text-pass">NEW</span>
                    <span><span className="font-medium">{entity.name}</span> <span className="text-muted">· {entity.kind}</span>: {entity.summary}</span>
                </li>
            ))}
            {delta.updatedEntities.map((entity) => {
                const before = previous.get(entity.id);
                return (
                    <li key={`upd-${entity.id}`} className={row}>
                        <span className="mt-0.5 shrink-0 rounded-full bg-kind-person/15 px-1.5 text-[10.5px] font-semibold text-kind-person">MATCHED</span>
                        <span>
                            <span className="font-medium">{entity.name}</span>
                            {before !== undefined && Math.abs(before - entity.stance) > 0.01 ? <span className="tabular-nums text-muted"> · stance {formatStance(before)} → {formatStance(entity.stance)} ({stanceBucket(entity.stance)})</span> : null}
                            <span className="block text-ink-2">{entity.summary}</span>
                        </span>
                    </li>
                );
            })}
            {delta.newRelations.map((relation) => (
                <li key={`rel-${relation.id}`} className={row}>
                    <span className="mt-0.5 shrink-0 rounded-full bg-surface-3 px-1.5 text-[10.5px] font-semibold text-ink-2">TIE</span>
                    <span><span className="font-medium">{nameOf(relation.source)}</span> <span className="text-ink-2">{relation.label}</span> <span className="font-medium">{nameOf(relation.target)}</span></span>
                </li>
            ))}
        </ul>
    );
}

/**
 * The living world. After a run the world stays: ask it another question, give
 * it more rounds, or feed it new information that is merged into the right
 * nodes and ties (with a preview before anything lands).
 */
export function KeepGoing({ onAskQuestion, onContinue, onPreviewInformation, onApplyInformation }: KeepGoingProps) {
    const agentStances = useAppSelector((state) => state.simulation.agents);
    const [question, setQuestion] = useState('');
    const [rounds, setRounds] = useState(DEFAULT_MORE_ROUNDS);
    const [text, setText] = useState('');
    const [preview, setPreview] = useState<PreviewState>({ kind: 'idle' });
    const [isApplying, setIsApplying] = useState(false);
    const previousStances = new Map(agentStances.map((agent) => [agent.entityId, agent.stance]));

    const askQuestion = (event: FormEvent) => {
        event.preventDefault();
        const trimmed = question.trim();
        if (trimmed.length < 8) return;
        onAskQuestion(trimmed, rounds);
        setQuestion('');
    };

    const previewText = async() => {
        const trimmed = text.trim();
        if (trimmed.length < 20) return;
        setPreview({ kind: 'loading' });
        try {
            setPreview({ kind: 'ready', delta: await onPreviewInformation(trimmed), text: trimmed });
        } catch (error) {
            setPreview({ kind: 'error', message: messageOf(error) });
        }
    };

    const apply = async() => {
        if (preview.kind !== 'ready') return;
        setIsApplying(true);
        try {
            await onApplyInformation(preview.text, preview.delta);
            setPreview({ kind: 'idle' });
            setText('');
        } catch (error) {
            setPreview({ kind: 'error', message: messageOf(error) });
        } finally {
            setIsApplying(false);
        }
    };

    return (
        <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-2">
                <h3 className="text-[11.5px] font-medium text-muted">Keep the world alive</h3>
                <div className="flex items-center gap-2">
                    <button type="button" className={ghostButton} onClick={() => onContinue(rounds)}>
                        <Plus className="size-3.5" aria-hidden="true" /> {plural(rounds, 'more round', 'more rounds')}
                    </button>
                    <label className="flex min-h-11 flex-1 items-center gap-2 text-[12px] text-muted lg:min-h-0 lg:flex-none">
                        <input type="range" min={MIN_ROUNDS} max={MAX_ROUNDS} value={rounds} className="w-full min-w-16 accent-(--accent) lg:w-20" aria-label="Rounds to add" onChange={(event) => setRounds(Number(event.target.value))} />
                    </label>
                </div>
                <form className="flex flex-col gap-1.5" onSubmit={askQuestion}>
                    <label className="sr-only" htmlFor="next-question">Ask another question of the same world</label>
                    <div className="flex gap-1.5">
                        <input id="next-question" className={field} maxLength={INPUT_LIMITS.question} placeholder="Ask another question of this world" value={question} onChange={(event) => setQuestion(event.target.value)} />
                        <button type="submit" className={`${solidButton} shrink-0 px-3`} aria-label="Ask the swarm" disabled={question.trim().length < 8}><MessageCircleQuestion className="size-4" /></button>
                    </div>
                </form>
            </section>

            <section className="flex flex-col gap-2">
                <h3 className="text-[11.5px] font-medium text-muted">Add information</h3>
                <textarea
                    id="add-information"
                    name="add-information"
                    className={`${field} min-h-[88px] resize-none`}
                    maxLength={INPUT_LIMITS.seed}
                    placeholder="Paste a follow-up article, a leaked memo, a poll… The AI maps it onto the right people and ties, or births new ones."
                    value={text}
                    onChange={(event) => {
                        setText(event.target.value);
                        if (preview.kind !== 'idle') setPreview({ kind: 'idle' });
                    }}
                />
                {preview.kind === 'ready' ? (
                    <div className="animate-rise rounded-lg border border-line bg-surface p-3">
                        <p className="mb-2 text-[12px] font-medium text-ink-2">What changes</p>
                        <DeltaPreview delta={preview.delta} previous={previousStances} />
                        <div className="mt-3 flex gap-2">
                            <button type="button" className={solidButton} disabled={isApplying} onClick={() => void apply()}>
                                <Check className="size-3.5" aria-hidden="true" /> {isApplying ? 'Applying…' : 'Apply to world'}
                            </button>
                            <button type="button" className={ghostButton} onClick={() => setPreview({ kind: 'idle' })}>
                                <X className="size-3.5" aria-hidden="true" /> Discard
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-2">
                        <button type="button" className={ghostButton} disabled={text.trim().length < 20 || preview.kind === 'loading'} onClick={() => void previewText()}>
                            <Sparkles className="size-3.5" aria-hidden="true" /> {preview.kind === 'loading' ? 'Reading…' : 'Preview changes'}
                            {preview.kind !== 'loading' ? <ArrowRight className="size-3.5" aria-hidden="true" /> : null}
                        </button>
                        {preview.kind === 'error' ? <p role="alert" className="text-[12px] text-accent-ink">{preview.message}</p> : null}
                    </div>
                )}
            </section>
        </div>
    );
}
