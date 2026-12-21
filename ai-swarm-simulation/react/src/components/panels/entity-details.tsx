import { createSelector } from '@reduxjs/toolkit';
import { useSelection, type CellId } from '@joint/react-plus';
import { stanceBucket, type Post } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { useAppSelector, type RootState } from '@/store/store';
import { useAgentOf } from '@/hooks/use-agent-of';

const STANCE_LABEL = { for: 'For', against: 'Against', neutral: 'Undecided' } as const;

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

/**
 * What the world knows about one entity: its summary, persona, ties and what
 * it said. Shared by the single dossier and the rows of a multi-selection.
 */
export function EntityDetails({ entityId }: { readonly entityId: CellId }) {
    // `data` keeps its reference while the layout only moves the node, so this does not re-render per frame.
    const data = useAppSelector((state) => {
        const cell = cellsSelectors.selectById(state.cells, entityId);
        return cell?.type === 'element' ? cell.data : undefined;
    });
    const relations = useAppSelector((state) => selectRelationsOf(state, entityId));
    const agent = useAgentOf(entityId);
    const posts = useAppSelector((state) => selectPostsOf(state, agent?.id));
    const { selectCells } = useSelection();
    if (!data) return null;
    return (
        <>
            <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{data.summary}</p>
            {agent ? (
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12.5px]">
                    <dt className="text-muted">Role</dt><dd>{agent.role}</dd>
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
        </>
    );
}
