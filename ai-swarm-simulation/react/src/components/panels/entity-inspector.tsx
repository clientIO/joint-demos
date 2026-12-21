import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Send } from 'lucide-react';
import { createSelector } from '@reduxjs/toolkit';
import { useSelection, type CellId } from '@joint/react-plus';
import { INPUT_LIMITS } from '@/features/llm/models';
import { stanceBucket, type Agent, type Post } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { useAppSelector, type RootState } from '@/store/store';

const STANCE_LABEL = { for: 'For', against: 'Against', neutral: 'Undecided' } as const;

interface EntityInspectorProps {
    readonly entityId: CellId;
    readonly onBack: () => void;
    readonly onInterview: (agent: Agent, question: string) => Promise<string>;
}

interface Exchange {
    readonly question: string;
    readonly answer: string | null;
    readonly error?: string;
}

interface RelationRow {
    readonly id: string;
    readonly label: string;
    readonly other: string;
    readonly otherId: CellId | undefined;
    readonly isOutgoing: boolean;
}

function areRowsEqual(a: readonly RelationRow[], b: readonly RelationRow[]): boolean {
    return a.length === b.length && a.every((row, index) => row.id === b[index].id && row.label === b[index].label && row.other === b[index].other);
}

/**
 * Relations of one entity. The mirror changes on every layout frame, so the
 * result is compared by value: the inspector re-renders only when a tie appears.
 */
const selectRelationsOf = createSelector(
    [(state: RootState) => cellsSelectors.selectAll(state.cells), (_state: RootState, entityId: CellId) => entityId],
    (cells, entityId): readonly RelationRow[] => {
        const names = new Map<CellId, string>();
        for (const cell of cells) if (cell.type === 'element' && cell.id !== undefined) names.set(cell.id, cell.data.name);
        const rows: RelationRow[] = [];
        for (const cell of cells) {
            if (cell.type !== 'link') continue;
            const sourceId = cell.source?.id;
            const targetId = cell.target?.id;
            if (sourceId !== entityId && targetId !== entityId) continue;
            const isOutgoing = sourceId === entityId;
            const otherId = isOutgoing ? targetId : sourceId;
            rows.push({ id: String(cell.id), label: cell.data.label, other: (otherId === undefined ? undefined : names.get(otherId)) ?? String(otherId ?? ''), otherId, isOutgoing });
        }
        return rows;
    },
    { memoizeOptions: { resultEqualityCheck: areRowsEqual }}
);

const NO_POSTS: readonly Post[] = [];

const selectPostsOf = createSelector(
    [(state: RootState) => state.simulation.posts, (_state: RootState, agentId: string | undefined) => agentId],
    (posts, agentId) => (agentId ? posts.filter((post) => post.agentId === agentId) : NO_POSTS)
);

/** The dossier of a selected entity: facts, relations, its posts and a live interview. */
export function EntityInspector({ entityId, onBack, onInterview }: EntityInspectorProps) {
    // `data` keeps its reference while the layout only moves the node, so this does not re-render per frame.
    const data = useAppSelector((state) => {
        const cell = cellsSelectors.selectById(state.cells, entityId);
        return cell?.type === 'element' ? cell.data : undefined;
    });
    const relations = useAppSelector((state) => selectRelationsOf(state, entityId));
    const agent = useAppSelector((state) => state.simulation.agents.find((candidate) => candidate.entityId === entityId));
    const posts = useAppSelector((state) => selectPostsOf(state, agent?.id));
    const canInterview = useAppSelector((state) => state.simulation.phase === 'done' || state.simulation.phase === 'simulating');
    const [exchanges, setExchanges] = useState<readonly Exchange[]>([]);
    const [draft, setDraft] = useState('');
    const [isAsking, setIsAsking] = useState(false);
    const { selectCells } = useSelection();
    const threadEndRef = useRef<HTMLDivElement>(null);

    // Keep the newest exchange in view; it lands below the relations and quotes.
    useEffect(() => {
        if (exchanges.length > 0) threadEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }, [exchanges]);

    if (!data) return null;

    const ask = async(event: FormEvent) => {
        event.preventDefault();
        const question = draft.trim();
        if (!agent || !question || isAsking) return;
        setDraft('');
        setIsAsking(true);
        setExchanges((previous) => [...previous, { question, answer: null }]);
        try {
            const answer = await onInterview(agent, question);
            setExchanges((previous) => previous.map((exchange, index) => (index === previous.length - 1 ? { ...exchange, answer } : exchange)));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            setExchanges((previous) => previous.map((exchange, index) => (index === previous.length - 1 ? { ...exchange, answer: '', error: message } : exchange)));
        } finally {
            setIsAsking(false);
        }
    };

    return (
        <div className="animate-rise flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-3 pt-3">
                <button type="button" className="pressable grid size-11 place-items-center rounded-full text-ink-2 lg:size-8 hover:bg-surface-2" onClick={onBack} aria-label="Back to the panel"><ArrowLeft className="size-4" /></button>
                <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted"><span className="size-2 rounded-full" style={{ background: `var(--kind-${data.kind})` }} aria-hidden="true" />{data.kind}{data.isAgent ? ' · agent' : ''}</span>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4">
                <h2 className="mt-2 text-[22px] leading-tight font-semibold tracking-[-0.02em]">{data.name}</h2>
                <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{data.summary}</p>
                {agent ? (
                    <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
                        <dt className="text-muted">Role</dt><dd>{agent.role.split(' · ')[0]}</dd>
                        <dt className="text-muted">Voice</dt><dd>{agent.voice}</dd>
                        <dt className="text-muted">Stance</dt><dd className="tabular-nums">{STANCE_LABEL[stanceBucket(agent.stance)]} ({agent.stance >= 0 ? '+' : ''}{agent.stance.toFixed(2)})</dd>
                        {agent.goals.length ? <><dt className="text-muted">Goals</dt><dd>{agent.goals.join(' · ')}</dd></> : null}
                    </dl>
                ) : null}
                {relations.length ? (
                    <section className="mt-4">
                        <h3 className="text-[11.5px] font-medium text-muted">Relations</h3>
                        <ul className="mt-1 flex flex-col gap-0.5 text-[13px]">
                            {relations.map((relation) => (
                                <li key={relation.id} className="flex gap-1.5">
                                    <span className="text-muted">{relation.isOutgoing ? '→' : '←'}</span>
                                    <span>
                                        <span className="text-ink-2">{relation.label}</span>{' '}
                                        {relation.otherId === undefined ? (
                                            <span className="font-medium">{relation.other}</span>
                                        ) : (
                                            <button type="button" className="font-medium underline-offset-2 hover:underline max-lg:py-2" onClick={() => selectCells([relation.otherId ?? ''])}>{relation.other}</button>
                                        )}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </section>
                ) : null}
                {posts.length ? (
                    <section className="mt-4">
                        <h3 className="text-[11.5px] font-medium text-muted">Said in the simulation</h3>
                        <ul className="mt-1 flex flex-col gap-2">
                            {posts.slice(-6).reverse().map((post) => <li key={post.id} className="rounded-lg bg-surface-2 px-3 py-2 text-[13px] leading-snug">{post.text}</li>)}
                        </ul>
                    </section>
                ) : null}
                {exchanges.length ? (
                    <ol className="mt-4 flex flex-col gap-3" aria-live="polite">
                        {exchanges.map((exchange, index) => (
                            <li key={`${index}-${exchange.question}`} className="flex flex-col gap-1.5">
                                <p className="self-end rounded-2xl rounded-br-sm bg-ink px-3 py-1.5 text-[13px] text-paper">{exchange.question}</p>
                                {exchange.answer === null ? <p className="text-[12.5px] text-muted">{data.name} is thinking…</p> : exchange.error ? <p role="alert" className="text-[12.5px] text-accent-ink">{exchange.error}</p> : <p className="self-start rounded-2xl rounded-bl-sm bg-surface-2 px-3 py-1.5 text-[13px] leading-snug">{exchange.answer}</p>}
                            </li>
                        ))}
                    </ol>
                ) : null}
                <div ref={threadEndRef} />
            </div>
            {agent && canInterview ? (
                <form className="flex gap-1.5 border-t border-line p-3" onSubmit={ask}>
                    <input className="min-w-0 flex-1 rounded-full border border-line bg-surface px-3.5 py-2 text-[13px] outline-none placeholder:text-muted focus-visible:border-accent" placeholder={`Ask ${data.name} anything`} maxLength={INPUT_LIMITS.interview} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`Interview ${data.name}`} />
                    <button type="submit" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-ink lg:size-9 text-paper hover:opacity-90 disabled:opacity-40" disabled={!draft.trim() || isAsking} aria-label="Send question"><Send className="size-4" /></button>
                </form>
            ) : null}
        </div>
    );
}
