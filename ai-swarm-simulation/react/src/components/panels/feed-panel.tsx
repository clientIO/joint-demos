import { createSelector } from '@reduxjs/toolkit';
import { WORLD_AUTHOR_ID, stanceBucket, type Agent, type EntityKind, type Post } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { BookOpenCheck, ChevronDown } from 'lucide-react';
import { AgentAvatar } from './agent-avatar';
import { SafeMarkdown, SourceList } from './safe-markdown';
import { useAppSelector, type RootState } from '@/store/store';
import { plural } from '@/features/plural';

const MAX_FEED = 120;

/**
 * Kind of each agent's entity. A node's kind is set at birth, so this is keyed
 * on the agents and on cell membership (`cells.ids` keeps its reference while
 * nodes only move): it does not rebuild on a layout frame.
 */
let kindsCache: { readonly agents: unknown; readonly ids: unknown; readonly kinds: ReadonlyMap<string, EntityKind> } | null = null;

function selectKindByAgent(state: RootState): ReadonlyMap<string, EntityKind> {
    const { agents } = state.simulation;
    const { ids } = state.cells;
    if (kindsCache?.agents === agents && kindsCache.ids === ids) return kindsCache.kinds;
    const kinds = new Map<string, EntityKind>();
    for (const agent of agents) {
        const cell = cellsSelectors.selectById(state.cells, agent.entityId);
        if (cell?.type === 'element') kinds.set(agent.id, cell.data.kind);
    }
    kindsCache = { agents, ids, kinds };
    return kinds;
}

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
                <p className="flex min-w-0 items-baseline gap-2 text-[12.5px]">
                    <span className="shrink-0 whitespace-nowrap font-semibold">{author?.name ?? 'Unknown'}</span>
                    <span className={`size-1.5 shrink-0 self-center rounded-full ${SENTIMENT_CLASS[stanceBucket(post.sentiment)]}`} aria-label={`${stanceBucket(post.sentiment)} tone`} />
                    <span className="min-w-0 max-w-[45%] truncate text-muted">{author?.role}</span>
                    <span className="ml-auto shrink-0 text-[11px] tabular-nums text-muted">R{post.round}</span>
                </p>
                {replyTo ? <p className="text-[11.5px] text-muted">replying to {replyTo.name}</p> : null}
                <p className="mt-0.5 text-[13.5px] leading-snug">{post.text}</p>
            </div>
        </li>
    );
}

/** What the tools found before the run, folded above the feed: the facts the agents argue from. */
function ResearchBrief() {
    const research = useAppSelector((state) => state.simulation.research);
    if (!research) return null;
    return (
        <details className="mx-3 mt-3 rounded-lg bg-surface-2 px-3 py-2 [&[open]>summary_svg]:rotate-180">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-[12.5px] font-medium">
                <BookOpenCheck className="size-3.5 text-muted" aria-hidden="true" />
                Research brief
                {research.sources.length > 0 ? <span className="font-normal text-muted">· {plural(research.sources.length, 'source')}</span> : null}
                <ChevronDown className="ml-auto size-3.5 text-muted transition-transform duration-200" aria-hidden="true" />
            </summary>
            <div className="mt-2 text-[12.5px]"><SafeMarkdown markdown={research.brief} /></div>
            <SourceList sources={research.sources} />
        </details>
    );
}

/** The social feed of the run, newest last, with the research brief above it when tools ran. */
export function FeedPanel() {
    const feed = useAppSelector(selectFeed);
    const phase = useAppSelector((state) => state.simulation.phase);
    if (feed.length === 0) {
        return (
            <>
                <ResearchBrief />
                <p className="px-4 py-8 text-center text-[13px] leading-relaxed text-muted">
                    {phase === 'idle' ? 'Posts appear here as agents start talking.' : phase === 'researching' ? 'Researching the real world behind the story…' : 'The cast is assembling. First posts land in round 1.'}
                </p>
            </>
        );
    }
    return (
        <>
            <ResearchBrief />
            <ol className="divide-y divide-line px-3" aria-live="polite" aria-relevant="additions">
                {feed.map(({ post, author, kind, replyTo }) => <PostCard key={post.id} post={post} author={author} kind={kind} replyTo={replyTo} />)}
            </ol>
        </>
    );
}
