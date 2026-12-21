import { createSelector } from '@reduxjs/toolkit';
import { WORLD_AUTHOR_ID, stanceBucket, type Agent, type EntityKind, type Post } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { AgentAvatar } from './agent-avatar';
import { useAppSelector, type RootState } from '@/store/store';

const MAX_FEED = 120;

/** Kind of each agent's entity; keyed on `cells.ids` so it does not rebuild on a layout frame. */
const selectKindByAgent = createSelector(
    [(state: RootState) => state.simulation.agents, (state: RootState) => state.cells.ids, (state: RootState) => state.cells],
    (agents, _ids, cells) => {
        const kinds = new Map<string, EntityKind>();
        for (const agent of agents) {
            const cell = cellsSelectors.selectById(cells, agent.entityId);
            if (cell?.type === 'element') kinds.set(agent.id, cell.data.kind);
        }
        return kinds;
    },
    { memoizeOptions: { resultEqualityCheck: (a: Map<string, EntityKind>, b: Map<string, EntityKind>) => a.size === b.size && [...a].every(([key, value]) => b.get(key) === value) }}
);

const selectFeed = createSelector(
    [(state: RootState) => state.simulation.posts, (state: RootState) => state.simulation.agents, selectKindByAgent],
    (posts, agents, kinds) => {
        const agentById = new Map(agents.map((agent) => [agent.id, agent]));
        const postById = new Map(posts.map((post) => [post.id, post]));
        return posts.slice(-MAX_FEED).reverse().map((post) => ({
            post,
            author: agentById.get(post.agentId),
            kind: kinds.get(post.agentId) ?? 'person',
            replyTo: post.replyTo ? agentById.get(postById.get(post.replyTo)?.agentId ?? '') : undefined,
        }));
    }
);

const SENTIMENT_CLASS = { for: 'bg-stance-for', against: 'bg-stance-against', neutral: 'bg-stance-neutral' } as const;

function PostCard({ post, author, kind, replyTo }: { readonly post: Post; readonly author: Agent | undefined; readonly kind: EntityKind; readonly replyTo: Agent | undefined }) {
    if (post.agentId === WORLD_AUTHOR_ID) {
        return (
            <li className="animate-rise rounded-lg border border-accent/40 bg-accent-soft px-3 py-2.5 text-[13px]">
                <span className="mr-1.5 text-[10.5px] font-semibold tracking-wide text-accent-ink uppercase">{post.text.startsWith('New question') ? 'World' : 'Breaking'}</span>
                {post.text}
            </li>
        );
    }
    return (
        <li className="animate-rise flex gap-2.5 px-1 py-2.5">
            <AgentAvatar name={author?.name ?? '?'} kind={kind} />
            <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-2 text-[12.5px]">
                    <span className="font-semibold">{author?.name ?? 'Unknown'}</span>
                    <span className={`size-1.5 shrink-0 self-center rounded-full ${SENTIMENT_CLASS[stanceBucket(post.sentiment)]}`} aria-label={`${stanceBucket(post.sentiment)} tone`} />
                    <span className="truncate text-muted">{author?.role.split(' · ')[0]}</span>
                    <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted">R{post.round}</span>
                </p>
                {replyTo ? <p className="text-[11.5px] text-muted">replying to {replyTo.name}</p> : null}
                <p className="mt-0.5 text-[13.5px] leading-snug">{post.text}</p>
            </div>
        </li>
    );
}

export function FeedPanel() {
    const feed = useAppSelector(selectFeed);
    const phase = useAppSelector((state) => state.simulation.phase);
    if (feed.length === 0) {
        return (
            <p className="px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
                {phase === 'idle' ? 'Posts appear here as agents start talking.' : 'The cast is assembling. First posts land in round 1.'}
            </p>
        );
    }
    return (
        <ol className="divide-y divide-line px-3" aria-live="polite" aria-relevant="additions">
            {feed.map(({ post, author, kind, replyTo }) => <PostCard key={post.id} post={post} author={author} kind={kind} replyTo={replyTo} />)}
        </ol>
    );
}
