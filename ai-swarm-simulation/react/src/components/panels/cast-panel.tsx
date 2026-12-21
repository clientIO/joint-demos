import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import { createSelector } from '@reduxjs/toolkit';
import { useSelection } from '@joint/react-plus';
import { STANCE_COLOR, isRunningPhase, stanceBucket } from '@/features/model';
import { INPUT_LIMITS } from '@/features/llm/models';
import { cellsSelectors } from '@/store/cells-slice';
import { AgentAvatar } from './agent-avatar';
import { useAppSelector, type RootState } from '@/store/store';
import { messageOf } from '@/features/errors';

/** Posts per agent; `posts` only changes reference when a post lands, never on a layout frame. */
const selectPostCounts = createSelector([(state: RootState) => state.simulation.posts], (posts) => {
    const counts = new Map<string, number>();
    for (const post of posts) counts.set(post.agentId, (counts.get(post.agentId) ?? 0) + 1);
    return counts;
});

const STANCE_WORD = { for: 'For', against: 'Against', neutral: 'Open' } as const;
const PLURAL = new Intl.PluralRules('en');

function formatPosts(count: number): string {
    return `${count} ${PLURAL.select(count) === 'one' ? 'post' : 'posts'}`;
}

function StanceBar({ stance }: { readonly stance: number }) {
    const color = STANCE_COLOR[stanceBucket(stance)];
    return (
        <span className="relative block h-1 w-full rounded-full bg-surface-3" aria-label={`Stance ${stance.toFixed(2)}`}>
            <span className="absolute top-0 bottom-0 left-1/2 w-px bg-line-strong" aria-hidden="true" />
            <span className="absolute top-0 bottom-0 rounded-full transition-all duration-500" style={{ background: color, left: stance < 0 ? `${50 + stance * 50}%` : '50%', width: `${Math.abs(stance) * 50}%` }} />
        </span>
    );
}

interface CastPanelProps {
    readonly onSurvey: (question: string) => Promise<void>;
}

/** One question to the whole cast; answers arrive as a card with each agent's sentiment. */
function SurveyBox({ onSurvey }: CastPanelProps) {
    const surveys = useAppSelector((state) => state.simulation.surveys);
    const agents = useAppSelector((state) => state.simulation.agents);
    const isRunning = useAppSelector((state) => isRunningPhase(state.simulation.phase));
    const [question, setQuestion] = useState('');
    const [isAsking, setIsAsking] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const nameOf = (agentId: string) => agents.find((agent) => agent.id === agentId)?.name ?? agentId;

    const submit = async(event: FormEvent) => {
        event.preventDefault();
        const trimmed = question.trim();
        if (trimmed.length < 5 || isAsking) return;
        setIsAsking(true);
        setError(null);
        try {
            await onSurvey(trimmed);
            setQuestion('');
        } catch (caught) {
            setError(messageOf(caught));
        } finally {
            setIsAsking(false);
        }
    };

    return (
        <div className="border-b border-line px-3 pt-3 pb-3">
            <form className="flex gap-1.5" onSubmit={submit}>
                <input className="min-w-0 flex-1 rounded-full border border-line bg-surface px-3.5 py-2 text-[13px] outline-none placeholder:text-muted focus-visible:border-line-strong" maxLength={INPUT_LIMITS.interview} placeholder="Survey everyone: ask the whole cast one question" aria-label="Survey the whole cast" value={question} disabled={isRunning} onChange={(event) => setQuestion(event.target.value)} />
                <button type="submit" className="pressable grid size-9 shrink-0 place-items-center rounded-full bg-ink text-paper hover:opacity-90 disabled:opacity-40" aria-label="Send survey" disabled={question.trim().length < 5 || isAsking || isRunning}><Send className="size-4" /></button>
            </form>
            {isAsking ? <p className="mt-2 text-[12px] text-muted">Collecting answers…</p> : null}
            {error ? <p role="alert" className="mt-2 text-[12px] text-accent-ink">{error}</p> : null}
            {surveys.length > 0 ? (
                <div className="mt-3 flex flex-col gap-3">
                    {surveys.slice(0, 2).map((survey) => {
                        const forCount = survey.answers.filter((answer) => stanceBucket(answer.sentiment) === 'for').length;
                        const againstCount = survey.answers.filter((answer) => stanceBucket(answer.sentiment) === 'against').length;
                        return (
                            <article key={survey.id} className="animate-rise rounded-lg bg-surface-2 p-3">
                                <p className="text-[12.5px] font-medium">{survey.question}</p>
                                <p className="mt-0.5 text-[11.5px] text-muted">{survey.answers.length} answers · {forCount} for · {againstCount} against · {survey.answers.length - forCount - againstCount} open</p>
                                <ul className="mt-2 flex flex-col gap-1.5">
                                    {survey.answers.map((answer) => (
                                        <li key={answer.agentId} className="flex gap-2 text-[12.5px] leading-snug">
                                            <span className="mt-1.5 size-1.5 shrink-0 rounded-full" style={{ background: STANCE_COLOR[stanceBucket(answer.sentiment)] }} aria-hidden="true" />
                                            <span><span className="font-medium">{nameOf(answer.agentId)}</span> <span className="text-ink-2">{answer.answer}</span></span>
                                        </li>
                                    ))}
                                </ul>
                            </article>
                        );
                    })}
                </div>
            ) : null}
        </div>
    );
}

/** The agents, with role, live stance and voice. Clicking one selects its node on the canvas. */
export function CastPanel({ onSurvey }: CastPanelProps) {
    const agents = useAppSelector((state) => state.simulation.agents);
    const counts = useAppSelector(selectPostCounts);
    const kindKey = useAppSelector((state) => agents.map((agent) => {
        const cell = cellsSelectors.selectById(state.cells, agent.entityId);
        return cell?.type === 'element' ? cell.data.kind : 'person';
    }).join(','));
    const kinds = kindKey.split(',');
    const { selectCells } = useSelection();
    if (agents.length === 0) {
        return <p className="px-4 py-8 text-center text-[13px] leading-relaxed text-muted">People and organisations from the story become agents once the world is mapped.</p>;
    }
    return (
        <>
            <SurveyBox onSurvey={onSurvey} />
            <ul className="flex flex-col gap-1 p-2">
                {agents.map((agent, index) => (
                    <li key={agent.id}>
                        <button type="button" className="pressable flex w-full gap-2.5 rounded-lg px-3 py-2.5 text-left hover:bg-surface-2" onClick={() => selectCells([agent.entityId])}>
                            <AgentAvatar name={agent.name} kind={kinds[index] === 'organization' ? 'organization' : 'person'} />
                            <span className="min-w-0 flex-1">
                                <span className="flex items-baseline justify-between gap-2">
                                    <span className="text-[13.5px] font-semibold">{agent.name}</span>
                                    <span className="text-[11px] tabular-nums text-muted">{formatPosts(counts.get(agent.id) ?? 0)}</span>
                                </span>
                                <span className="block text-[12px] text-muted">{agent.role} · {agent.voice}</span>
                                <span className="mt-2 flex items-center gap-2">
                                    <StanceBar stance={agent.stance} />
                                    <span className="min-w-[5.5rem] shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums text-ink-2">{STANCE_WORD[stanceBucket(agent.stance)]} {agent.stance >= 0 ? '+' : ''}{agent.stance.toFixed(2)}</span>
                                </span>
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </>
    );
}
