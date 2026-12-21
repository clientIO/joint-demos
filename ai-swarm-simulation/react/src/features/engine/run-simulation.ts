import type { Dispatch } from '@reduxjs/toolkit';
import type { GraphApi } from '@joint/react-plus';
import { CLASHED_LABEL, CONVERSATION_WEIGHT, ENTITY_KINDS, RALLIED_LABEL, relationId, type Agent, type EntityCell, type Post, type RelationCell, type Research, type RoundSummary } from '@/features/model';
import { entityToCell, relationToCell } from '@/features/graph/cells';
import { simulationActions } from '@/store/simulation-slice';
import { monitorActions } from '@/store/monitor-slice';
import { type ExtractedEntity, type ExtractedRelation, type RoundContext, type SimulationEngine, type WorldGraph } from './types';
import { canSpeakKind } from '@/features/model';
import { researchNotes } from './research-notes';
import { createRoundPrefetcher } from './round-prefetcher';
import { dedupeById } from '@/features/dedupe';
import { plural } from '@/features/plural';
import { withMinimumEntities, withMinimumRelations } from './connections';

/** Pace between nodes appearing, so the graph is seen growing. */
const NODE_REVEAL_MS = 90;
/** Pace between posts inside a round, so the feed streams. */
const POST_REVEAL_MS = 420;
/** A big world paces faster per item, so growing it or showing one round never takes longer than these. */
const NODE_REVEAL_BUDGET_MS = 4000;
const ROUND_REVEAL_BUDGET_MS = 10_000;
/** Steps a reveal is split into at most; past that, items arrive in chunks. */
const NODE_REVEAL_STEPS = Math.round(NODE_REVEAL_BUDGET_MS / NODE_REVEAL_MS);
const POST_REVEAL_STEPS = Math.round(ROUND_REVEAL_BUDGET_MS / POST_REVEAL_MS);

/** The pause after each of `count` steps: `paceMs`, shortened so all of them fit in `budgetMs`. */
function revealDelay(count: number, paceMs = NODE_REVEAL_MS, budgetMs = NODE_REVEAL_BUDGET_MS): number {
    return Math.min(paceMs, budgetMs / Math.max(1, count));
}

/**
 * Splits `items` into at most `maxSteps` reveal steps. A small world shows one
 * item per step; a big one shows a chunk per step, each chunk one graph
 * transaction (one React commit), not thousands of single-item commits.
 */
function revealSteps<Item>(items: readonly Item[], maxSteps: number): Item[][] {
    const size = Math.max(1, Math.ceil(items.length / maxSteps));
    const steps: Item[][] = [];
    for (let start = 0; start < items.length; start += size) steps.push(items.slice(start, start + size));
    return steps;
}
/** Pause between rounds. */
const ROUND_PAUSE_MS = 900;
/** Transient writes (pulses, counters) stay off any undo stack. */
const TRANSIENT = { skipHistory: true } as const;
/** A travelling token lives this long; afterwards its SMIL nodes are removed from the link. */
const TOKEN_LIFETIME_MS = 1400;

export interface RunHandle {
    readonly stop: () => void;
    /** God's-eye injection: a headline every agent sees in the next round not yet on screen. */
    readonly inject: (headline: string) => void;
    /** The world as it stands (entities plus every tie born so far); interviews read it. */
    readonly getWorld: () => WorldGraph;
}

/** An existing world to continue from instead of mapping the story again. */
export interface ResumeFrom {
    readonly graph: WorldGraph;
    readonly agents: readonly Agent[];
    readonly posts: readonly Post[];
    /** Rounds already simulated; new rounds count on from here. */
    readonly startRound: number;
    /** The question changed: agents take positions again before the rounds. */
    readonly isNewQuestion: boolean;
    /** What the tools found earlier; a new question researches again. */
    readonly research: Research | null;
}

interface RunOptions {
    readonly engine: SimulationEngine;
    /** Maps a thrown error to the message shown to the user (provider-aware, redacted). */
    readonly describeFailure: (error: unknown) => string;
    readonly resumeFrom?: ResumeFrom;
    readonly graphApi: GraphApi<EntityCell, RelationCell>;
    readonly dispatch: Dispatch;
    readonly seed: string;
    readonly question: string;
    readonly totalRounds: number;
    /** Ties a new world gets at least (a resumed world keeps its own). */
    readonly minRelations?: number;
    /** Nodes a new world gets at least. */
    readonly minEntities?: number;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) {
            reject(new DOMException('Simulation stopped.', 'AbortError'));
            return;
        }
        const timer = setTimeout(() => {
            signal.removeEventListener('abort', onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            clearTimeout(timer);
            reject(new DOMException('Simulation stopped.', 'AbortError'));
        };
        signal.addEventListener('abort', onAbort, { once: true });
    });
}

/**
 * Drives one full run: extract → cast → rounds → report. The graph is written
 * through the React graph API (so the paper animates and the Redux mirror
 * receives deltas); everything else goes to the simulation slice.
 */
export function runSimulation(options: RunOptions): RunHandle {
    const { engine, graphApi, dispatch, seed, question, totalRounds, describeFailure, resumeFrom, minRelations = 0, minEntities = 0 } = options;
    let research: Research | null = resumeFrom?.research ?? null;
    /** The story as the engine reads it: with the research notes once there are some. */
    const groundedSeed = () => seed + researchNotes(research);
    const controller = new AbortController();
    const { signal } = controller;
    const injected: string[] = [];
    let restartWithInjection = (): void => undefined;
    const { phaseChanged, agentsCast, roundStarted, postsAdded, roundFinished, forecastReady, failed } = simulationActions;
    const log = (text: string, level: 'info' | 'ok' | 'warn' = 'info') => dispatch(monitorActions.logged({ level, text }));

    let liveGraph: WorldGraph = resumeFrom?.graph ?? { entities: [], relations: [] };
    let liveAgents: readonly Agent[] = resumeFrom?.agents ?? [];
    let posts: readonly Post[] = resumeFrom?.posts ?? [];
    const rounds: RoundSummary[] = [];

    /** Ties the engine proposed land as the round opens, before any reply can pulse along them. */
    const landNewTies = (round: number, proposed: readonly ExtractedRelation[]) => {
        const known = new Set(liveGraph.relations.map((relation) => relationId(relation.source, relation.target)));
        const fresh = dedupeById(proposed.filter((relation) => !known.has(relationId(relation.source, relation.target))));
        if (fresh.length === 0) return;
        log(`Round ${round}: ${plural(fresh.length, 'new tie', 'new ties')} in the world`);
        graphApi.transaction(() => {
            for (const relation of fresh) graphApi.setCell(relationToCell(relation));
        });
        liveGraph = { ...liveGraph, relations: [...liveGraph.relations, ...fresh] };
    };

    /** After the posts played: the new stances reach the cast and the canvas, and the round is recorded. */
    const settleRound = async(summary: RoundSummary) => {
        dispatch(agentsCast(liveAgents));
        graphApi.transaction(() => {
            for (const agent of liveAgents) {
                graphApi.setCellData(agent.entityId, (previous) => ({ ...previous, stance: agent.stance }), TRANSIENT);
            }
        });
        rounds.push(summary);
        dispatch(roundFinished(summary));
        await wait(ROUND_PAUSE_MS, signal);
    };

    /** The god's-eye forecast over the whole run, grounded in the research when tools ran. */
    const writeForecast = async() => {
        dispatch(phaseChanged({ phase: 'reporting', status: 'Writing the forecast' }));
        const finalContext: RoundContext = { round: totalRounds, totalRounds, question, seed, graph: liveGraph, agents: liveAgents, posts, injectedEvents: [], signal, research };
        const report = await engine.writeReport(finalContext, rounds);
        signal.throwIfAborted();
        log(`Forecast ready: ${report.verdict}, confidence ${Math.round(report.confidence * 100)}%`, 'ok');
        dispatch(forecastReady(research?.sources.length ? { ...report, sources: research.sources } : report));
    };

    /**
     * Lets the tools look up the real world behind the story. Research only
     * grounds the run: if it fails, the run carries on with the story alone.
     */
    const researchWorld = async(researchStory: NonNullable<SimulationEngine['research']>): Promise<Research | null> => {
        dispatch(phaseChanged({ phase: 'researching', status: 'Researching the real world behind the story' }));
        try {
            const found = await researchStory(seed, question, signal);
            signal.throwIfAborted();
            if (!found) {
                log('Research: nothing real to look up; the run uses the story alone');
                return null;
            }
            log(`Research: ${plural(found.sources.length, 'source')} read`, 'ok');
            dispatch(simulationActions.researched(found));
            return found;
        } catch (error) {
            if (signal.aborted) throw error;
            log(`Research skipped: ${describeFailure(error)}`, 'warn');
            return null;
        }
    };

    /**
     * Shows a round's posts one by one: each lands in the feed, lights its
     * author up and pulses along (or creates) the tie to the agent it answers.
     */
    const revealPosts = async(posts: readonly Post[], feedBefore: readonly Post[], speakers: readonly Agent[]): Promise<void> => {
        // Lookups built once per round: a world of thousands posts thousands of times.
        const lookup: PulseLookup = {
            agentById: new Map(speakers.map((agent) => [agent.id, agent])),
            postById: new Map(feedBefore.map((post) => [post.id, post])),
            relationById: new Map(liveGraph.relations.map((relation) => [relationId(relation.source, relation.target), relation])),
        };
        const steps = revealSteps(posts, POST_REVEAL_STEPS);
        const delay = revealDelay(steps.length, POST_REVEAL_MS, ROUND_REVEAL_BUDGET_MS);
        const born: ExtractedRelation[] = [];
        try {
            for (const step of steps) {
                // Pause first: the round's new ties were written just before and must reach the React store before a pulse updates them.
                await wait(delay, signal);
                const plan: PulsePlan = { authors: new Map(), pulses: new Map(), born: new Map() };
                dispatch(postsAdded(step));
                for (const post of step) {
                    lookup.postById.set(post.id, post);
                    planPulse(plan, post, lookup);
                }
                born.push(...applyPulses(graphApi, plan, signal));
            }
        } finally {
            // One merge per round, not a copy of every tie per post.
            if (born.length > 0) liveGraph = { ...liveGraph, relations: [...liveGraph.relations, ...born] };
        }
    };

    /** Maps the story into a fresh world. A streaming engine draws nodes while it answers; the rest are revealed node by node. */
    const mapWorld = async(): Promise<WorldGraph> => {
        graphApi.resetCells([]);
        const shown = new Set<string>();
        // A hedged loser can still stream a partial answer after the call returned: ignore it.
        let isStreaming = true;
        const show = (entities: readonly ExtractedEntity[]) => {
            const fresh = entities.filter((entity) => !shown.has(entity.id));
            if (!isStreaming || fresh.length === 0 || signal.aborted) return;
            graphApi.transaction(() => {
                for (const entity of fresh) {
                    graphApi.setCell(entityToCell(entity, shown.size, false));
                    shown.add(entity.id);
                }
            });
            dispatch(phaseChanged({ phase: 'extracting', status: `Mapping the world: ${shown.size} found so far` }));
        };
        const mapped = await engine.extractGraph(groundedSeed(), question, signal, show).finally(() => {
            isStreaming = false;
        });
        signal.throwIfAborted();
        const graph = withMinimumRelations(withMinimumEntities(mapped, seed, question, minEntities), seed, minRelations);
        const addedEntities = graph.entities.length - mapped.entities.length;
        const addedTies = graph.relations.length - mapped.relations.length;
        const topUp = [addedEntities > 0 ? plural(addedEntities, 'entity', 'entities') : '', addedTies > 0 ? plural(addedTies, 'tie') : ''].filter(Boolean).join(' and ');
        log(`World mapped: ${graph.entities.length} entities, ${graph.relations.length} ties${topUp ? ` (${topUp} added to reach the minimum)` : ''}`, 'ok');
        if (!graph.entities.some((entity) => canSpeakKind(entity.kind))) {
            throw new Error('No people or organisations found in the seed: nobody could speak. Try a more concrete story.');
        }
        dispatch(phaseChanged({ phase: 'extracting', status: `Mapping ${graph.entities.length} entities` }));
        dispatch(simulationActions.worldMapped(ENTITY_KINDS.filter((kind) => graph.entities.some((entity) => entity.kind === kind))));
        // A streamed node the final answer dropped (a model changed its mind, or a fallback model took over) goes away.
        const finalIds = new Set(graph.entities.map((entity) => entity.id));
        const dropped = [...shown].filter((id) => !finalIds.has(id));
        if (dropped.length > 0) graphApi.removeCells(dropped);
        // Each tie lands as soon as both ends exist, so the layout is held together while it
        // grows instead of flying apart and snapping back when the edges arrive at the end.
        const tiesOf = new Map<string, ExtractedRelation[]>();
        for (const relation of graph.relations) {
            for (const end of [relation.source, relation.target]) {
                const ties = tiesOf.get(end);
                if (ties) ties.push(relation);
                else tiesOf.set(end, [relation]);
            }
        }
        const placed = new Set<string>();
        const steps = revealSteps([...graph.entities.entries()], NODE_REVEAL_STEPS);
        for (const step of steps) {
            let hasNewNode = false;
            graphApi.transaction(() => {
                for (const [index, entity] of step) {
                    placed.add(entity.id);
                    // A streamed node keeps its place but takes the final answer's data (another model may have won the race).
                    if (shown.has(entity.id)) {
                        graphApi.setCellData(entity.id, (previous) => ({ ...previous, ...entityToCell(entity, index, false).data }));
                    } else {
                        graphApi.setCell(entityToCell(entity, index, false));
                        hasNewNode = true;
                    }
                    // A tie lands with its second end, so each one is written exactly once.
                    for (const relation of tiesOf.get(entity.id) ?? []) {
                        const otherId = relation.source === entity.id ? relation.target : relation.source;
                        if (otherId !== entity.id && placed.has(otherId)) graphApi.setCell(relationToCell(relation));
                    }
                }
            });
            if (hasNewNode) await wait(revealDelay(steps.length), signal);
        }
        await wait(ROUND_PAUSE_MS, signal);
        return graph;
    };

    /** Gives the speaking entities their personas (or new positions on a new question). */
    const castWorld = async(graph: WorldGraph): Promise<readonly Agent[]> => {
        dispatch(phaseChanged({ phase: 'casting', status: resumeFrom ? 'Taking positions on the new question' : 'Casting agents' }));
        const agents = await engine.castAgents(graph, groundedSeed(), question, signal);
        signal.throwIfAborted();
        log(resumeFrom ? `Recast: ${agents.length} agents took positions on the new question` : `Cast: ${agents.length} agents with a voice`, 'ok');
        dispatch(resumeFrom ? simulationActions.agentsCast(agents) : agentsCast(agents));
        const steps = revealSteps(agents, resumeFrom ? 1 : NODE_REVEAL_STEPS);
        for (const step of steps) {
            graphApi.transaction(() => {
                for (const agent of step) graphApi.setCellData(agent.entityId, (previous) => ({ ...previous, isAgent: true, stance: agent.stance }), TRANSIENT);
            });
            if (!resumeFrom) await wait(revealDelay(steps.length), signal);
        }
        await wait(ROUND_PAUSE_MS, signal);
        return agents;
    };

    void (async() => {
        try {
            log(resumeFrom ? `${resumeFrom.isNewQuestion ? 'New question' : 'Continuing'}: ${totalRounds - resumeFrom.startRound} more rounds on the same world` : `Run started: ${totalRounds} rounds · ${seed.length} characters of story`);
            if (engine.research && (!resumeFrom || resumeFrom.isNewQuestion)) research = await researchWorld(engine.research) ?? research;
            const graph = resumeFrom ? resumeFrom.graph : await mapWorld();
            liveGraph = graph;
            const agents = resumeFrom && !resumeFrom.isNewQuestion ? resumeFrom.agents : await castWorld(graph);

            // The rounds. A round's answer is known before its posts finish animating, so the
            // next round's call starts right away and the reveal hides the model's latency.
            liveAgents = agents;
            const firstRound = (resumeFrom?.startRound ?? 0) + 1;
            const prefetcher = createRoundPrefetcher({
                signal,
                runRound: engine.runRound,
                takeInjected: () => injected.splice(0),
                contextFor: (round, injectedEvents, roundSignal) => ({ round, totalRounds, question, seed, graph: liveGraph, agents: liveAgents, posts, injectedEvents, signal: roundSignal, research }),
            });
            restartWithInjection = () => {
                const round = prefetcher.restart();
                if (round !== null) log(`Breaking news reaches round ${round}: asking again with it`);
            };
            if (firstRound <= totalRounds) prefetcher.start(firstRound);
            for (let round = firstRound; round <= totalRounds; round++) {
                dispatch(roundStarted(round));
                const result = await prefetcher.take();
                signal.throwIfAborted();
                log(`Round ${round}: ${result.posts.length} posts, mood ${result.summary.mood >= 0 ? '+' : ''}${result.summary.mood.toFixed(2)}`);
                // A model can answer with valid JSON and still say nothing; say so instead of finishing an empty run.
                if (result.posts.length === 0) log(`Round ${round}: the engine returned no posts`, 'warn');
                const speakers = liveAgents;
                const feedBefore = posts;
                posts = [...posts, ...result.posts];
                liveAgents = liveAgents.map((agent) => ({ ...agent, stance: result.stances[agent.id] ?? agent.stance }));
                landNewTies(round, result.newRelations);
                if (round < totalRounds) prefetcher.start(round + 1);
                else prefetcher.finish();

                await revealPosts(result.posts, feedBefore, speakers);
                await settleRound(result.summary);
            }
            await writeForecast();
        } catch (error) {
            // An aborted run says nothing: either the user stopped it (the hook
            // reports that) or a newer run replaced it and owns the UI now.
            if (signal.aborted) return;
            // Any call still in flight (a prefetched round, a hedged race) stops spending quota.
            controller.abort();
            const message = describeFailure(error);
            log(`Run failed: ${message}`, 'warn');
            dispatch(failed(message));
        }
    })();

    return {
        stop: () => controller.abort(),
        inject: (headline) => {
            if (injected.includes(headline)) return;
            injected.push(headline);
            // The next round's call may already be running without it: ask again so the agents see the news.
            restartWithInjection();
        },
        getWorld: () => liveGraph,
    };
}

/**
 * Lights the author up and sends a token along the link to the agent it
 * answers. Two agents who talk for the first time get a dashed tie on the spot
 * (rallied or clashed, by whether their stances agree), so the world visibly
 * grows out of the conversation. Returns that new tie, if one was born.
 */
interface PulseLookup {
    readonly agentById: ReadonlyMap<string, Agent>;
    readonly postById: Map<string, Post>;
    /** Keyed by `relationId`, so either direction of a tie finds it. */
    readonly relationById: Map<string, ExtractedRelation>;
}

/** What one chunk of posts does to the graph, gathered first so each cell is written once. */
interface PulsePlan {
    /** Per author entity: posts added and the sentiment of the last one. */
    readonly authors: Map<string, { count: number; sentiment: number }>;
    /** Existing ties a reply travels along (by cell id), with the entity it starts from. */
    readonly pulses: Map<string, string>;
    /** Ties a reply between strangers creates, with the entity it starts from. */
    readonly born: Map<string, { readonly relation: ExtractedRelation; readonly from: string }>;
}

/** Adds one post to the plan: its author lights up; a reply pulses (or creates) the tie to the agent it answers. */
function planPulse(plan: PulsePlan, post: Post, lookup: PulseLookup): void {
    const author = lookup.agentById.get(post.agentId);
    if (!author) return;
    const lit = plan.authors.get(author.entityId);
    plan.authors.set(author.entityId, { count: (lit?.count ?? 0) + 1, sentiment: post.sentiment });
    if (!post.replyTo) return;
    const target = lookup.postById.get(post.replyTo);
    const targetAgent = target ? lookup.agentById.get(target.agentId) : undefined;
    if (!targetAgent || targetAgent.id === author.id) return;
    const id = relationId(author.entityId, targetAgent.entityId);
    const existing = lookup.relationById.get(id);
    if (existing) {
        // The cell carries the tie's own id (a bundled scenario names its ties), not the lookup key.
        if (!plan.born.has(existing.id)) plan.pulses.set(existing.id, author.entityId);
        return;
    }
    const relation = { id, source: author.entityId, target: targetAgent.entityId, label: author.stance * targetAgent.stance >= 0 ? RALLIED_LABEL : CLASHED_LABEL, weight: CONVERSATION_WEIGHT };
    lookup.relationById.set(id, relation);
    plan.born.set(id, { relation, from: author.entityId });
}

/** Writes a chunk's plan in one transaction; returns the ties it created. */
function applyPulses(graphApi: GraphApi<EntityCell, RelationCell>, plan: PulsePlan, signal: AbortSignal): ExtractedRelation[] {
    const now = Date.now();
    graphApi.transaction(() => {
        for (const [entityId, { count, sentiment }] of plan.authors) {
            graphApi.setCellData(entityId, (previous) => ({ ...previous, postCount: (typeof previous.postCount === 'number' ? previous.postCount : 0) + count, lastPostAt: now, lastSentiment: sentiment }), TRANSIENT);
        }
        for (const [id, from] of plan.pulses) graphApi.setCellData(id, (previous) => ({ ...previous, pulseAt: now, pulseFrom: from }), TRANSIENT);
        for (const { relation, from } of plan.born.values()) {
            // One write: the new cell carries its pulse, a `setCellData` on it would not find it committed yet.
            const cell = relationToCell(relation);
            graphApi.setCell({ ...cell, data: { ...cell.data, pulseAt: now, pulseFrom: from }}, TRANSIENT);
        }
    });
    // Remove the tokens once they have played, so links do not accumulate frozen SMIL nodes.
    const played = [...plan.pulses.keys(), ...plan.born.keys()];
    setTimeout(() => {
        if (signal.aborted) return;
        graphApi.transaction(() => {
            for (const id of played) {
                if (!graphApi.graph.getCell(id)) continue;
                graphApi.setCellData(id, (previous) => {
                    const next = { ...previous };
                    delete next.pulseAt;
                    delete next.pulseFrom;
                    return next;
                }, TRANSIENT);
            }
        });
    }, TOKEN_LIFETIME_MS);
    return [...plan.born.values()].map(({ relation }) => relation);
}

