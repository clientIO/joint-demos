import type { Dispatch } from '@reduxjs/toolkit';
import type { GraphApi } from '@joint/react-plus';
import { CLASHED_LABEL, CONVERSATION_WEIGHT, ENTITY_KINDS, RALLIED_LABEL, relationId, type Agent, type EntityCell, type Post, type RelationCell, type RoundSummary } from '@/features/model';
import { entityToCell, relationToCell } from '@/features/graph/cells';
import { simulationActions } from '@/store/simulation-slice';
import { monitorActions } from '@/store/monitor-slice';
import { canSpeak, type ExtractedEntity, type ExtractedRelation, type RoundContext, type RoundResult, type SimulationEngine, type WorldGraph } from './types';

/** Pace between nodes appearing, so the graph is seen growing. */
const NODE_REVEAL_MS = 90;
/** Pace between posts inside a round, so the feed streams. */
const POST_REVEAL_MS = 420;
/** Pause between rounds. */
const ROUND_PAUSE_MS = 900;
/** Transient writes (pulses, counters) stay off any undo stack. */
const TRANSIENT = { skipHistory: true } as const;
/** A travelling token lives this long; afterwards its SMIL nodes are removed from the link. */
const TOKEN_LIFETIME_MS = 1400;

/** A round's engine call, started ahead of time while the previous round animates. */
interface PendingRound {
    readonly round: number;
    /** Breaking news this call was asked with; a restart carries it over. */
    readonly events: readonly string[];
    readonly request: Promise<RoundResult>;
    readonly controller: AbortController;
}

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
    const { engine, graphApi, dispatch, seed, question, totalRounds, describeFailure, resumeFrom } = options;
    const controller = new AbortController();
    const { signal } = controller;
    const injected: string[] = [];
    /** The round call that has started but whose posts are not shown yet. */
    let nextRound: PendingRound | null = null;
    let restartWithInjection = (): void => undefined;
    const { phaseChanged, agentsCast, roundStarted, postAdded, roundFinished, reportReady, failed } = simulationActions;
    const log = (text: string, level: 'info' | 'ok' | 'warn' = 'info') => dispatch(monitorActions.logged({ level, text }));

    let liveGraph: WorldGraph = resumeFrom?.graph ?? { entities: [], relations: [] };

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
        const graph = await engine.extractGraph(seed, question, signal, show).finally(() => {
            isStreaming = false;
        });
        signal.throwIfAborted();
        log(`World mapped: ${graph.entities.length} entities, ${graph.relations.length} ties`, 'ok');
        if (!graph.entities.some((entity) => canSpeak(entity.kind))) {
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
        const placed = new Set<string>();
        const pending = [...graph.relations];
        for (const [index, entity] of graph.entities.entries()) {
            placed.add(entity.id);
            const isShown = shown.has(entity.id);
            const ready = pending.filter((relation) => placed.has(relation.source) && placed.has(relation.target));
            graphApi.transaction(() => {
                // A streamed node keeps its place but takes the final answer's data (another model may have won the race).
                if (isShown) graphApi.setCellData(entity.id, (previous) => ({ ...previous, ...entityToCell(entity, index, false).data }));
                else graphApi.setCell(entityToCell(entity, index, false));
                for (const relation of ready) {
                    graphApi.setCell(relationToCell(relation));
                    pending.splice(pending.indexOf(relation), 1);
                }
            });
            if (!isShown) await wait(NODE_REVEAL_MS, signal);
        }
        await wait(ROUND_PAUSE_MS, signal);
        return graph;
    };

    /** Gives the speaking entities their personas (or new positions on a new question). */
    const castWorld = async(graph: WorldGraph): Promise<readonly Agent[]> => {
        dispatch(phaseChanged({ phase: 'casting', status: resumeFrom ? 'Taking positions on the new question' : 'Casting agents' }));
        const agents = await engine.castAgents(graph, seed, question, signal);
        signal.throwIfAborted();
        log(resumeFrom ? `Recast: ${agents.length} agents took positions on the new question` : `Cast: ${agents.length} agents with a voice`, 'ok');
        dispatch(resumeFrom ? simulationActions.recast(agents) : agentsCast(agents));
        for (const agent of agents) {
            graphApi.setCellData(agent.entityId, (previous) => ({ ...previous, isAgent: true, stance: agent.stance }), TRANSIENT);
            if (!resumeFrom) await wait(NODE_REVEAL_MS, signal);
        }
        await wait(ROUND_PAUSE_MS, signal);
        return agents;
    };

    void (async() => {
        try {
            log(resumeFrom ? `${resumeFrom.isNewQuestion ? 'New question' : 'Continuing'}: ${totalRounds - resumeFrom.startRound} more rounds on the same world` : `Run started: ${totalRounds} rounds · ${seed.length} characters of story`);
            const graph = resumeFrom ? resumeFrom.graph : await mapWorld();
            liveGraph = graph;
            const agents = resumeFrom && !resumeFrom.isNewQuestion ? resumeFrom.agents : await castWorld(graph);

            // 3. Rounds. A round's answer is known before its posts finish animating, so the
            // next round's call starts right away and the reveal hides the model's latency.
            let liveAgents: readonly Agent[] = agents;
            let posts: readonly Post[] = resumeFrom?.posts ?? [];
            const rounds: RoundSummary[] = [];
            const firstRound = (resumeFrom?.startRound ?? 0) + 1;
            const startRound = (round: number): PendingRound => {
                const roundController = new AbortController();
                const events = [...(nextRound?.round === round ? nextRound.events : []), ...injected.splice(0)];
                const context: RoundContext = { round, totalRounds, question, seed, graph: liveGraph, agents: liveAgents, posts, injectedEvents: events, signal: AbortSignal.any([signal, roundController.signal]) };
                const request = engine.runRound(context);
                // Awaited later; until then a rejection (a stopped or restarted call) must not surface as unhandled.
                request.catch(() => undefined);
                return { round, events, request, controller: roundController };
            };
            /** The round's answer; follows a restart (an injected event) instead of failing on the aborted call. */
            const awaitRound = async(): Promise<RoundResult> => {
                for (;;) {
                    const current = nextRound;
                    if (!current) throw new Error('No round in flight.');
                    try {
                        return await current.request;
                    } catch (error) {
                        if (nextRound === current || signal.aborted) throw error;
                    }
                }
            };
            restartWithInjection = () => {
                if (!nextRound) return;
                nextRound.controller.abort();
                nextRound = startRound(nextRound.round);
                log(`Breaking news reaches round ${nextRound.round}: asking again with it`);
            };
            nextRound = firstRound <= totalRounds ? startRound(firstRound) : null;
            for (let round = firstRound; round <= totalRounds && nextRound; round++) {
                dispatch(roundStarted(round));
                const result = await awaitRound();
                signal.throwIfAborted();
                log(`Round ${round}: ${result.posts.length} posts, mood ${result.summary.mood >= 0 ? '+' : ''}${result.summary.mood.toFixed(2)}`);
                // A model can answer with valid JSON and still say nothing; say so instead of finishing an empty run.
                if (result.posts.length === 0) log(`Round ${round}: the engine returned no posts`, 'warn');
                const speakers = liveAgents;
                const feedBefore = posts;
                posts = [...posts, ...result.posts];
                liveAgents = liveAgents.map((agent) => ({ ...agent, stance: result.stances[agent.id] ?? agent.stance }));
                // Ties the engine proposes land as the round opens (before any reply can pulse along them).
                const known = new Set(liveGraph.relations.map((relation) => relationId(relation.source, relation.target)));
                const freshRelations = dedupeRelations(result.newRelations.filter((relation) => !known.has(relationId(relation.source, relation.target))));
                if (freshRelations.length > 0) {
                    log(`Round ${round}: ${freshRelations.length} new ${freshRelations.length === 1 ? 'tie' : 'ties'} in the world`);
                    graphApi.transaction(() => {
                        for (const relation of freshRelations) graphApi.setCell(relationToCell(relation));
                    });
                    liveGraph = { ...liveGraph, relations: [...liveGraph.relations, ...freshRelations] };
                }
                nextRound = round < totalRounds ? startRound(round + 1) : null;

                let revealed = feedBefore;
                for (const post of result.posts) {
                    if (signal.aborted) throw new DOMException('Simulation stopped.', 'AbortError');
                    dispatch(postAdded(post));
                    revealed = [...revealed, post];
                    const bornRelation = pulse(graphApi, post, speakers, revealed, liveGraph.relations, signal);
                    if (bornRelation) liveGraph = { ...liveGraph, relations: [...liveGraph.relations, bornRelation] };
                    await wait(POST_REVEAL_MS, signal);
                }
                dispatch(agentsCast(liveAgents));
                graphApi.transaction(() => {
                    for (const agent of liveAgents) {
                        graphApi.setCellData(agent.entityId, (previous) => ({ ...previous, stance: agent.stance }), TRANSIENT);
                    }
                });
                rounds.push(result.summary);
                dispatch(roundFinished(result.summary));
                await wait(ROUND_PAUSE_MS, signal);
            }

            // 4. Report.
            dispatch(phaseChanged({ phase: 'reporting', status: 'Writing the forecast' }));
            const finalContext: RoundContext = { round: totalRounds, totalRounds, question, seed, graph: liveGraph, agents: liveAgents, posts, injectedEvents: [], signal };
            const report = await engine.writeReport(finalContext, rounds);
            signal.throwIfAborted();
            log(`Forecast ready: ${report.verdict}, confidence ${Math.round(report.confidence * 100)}%`, 'ok');
            dispatch(reportReady(report));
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
            injected.push(headline);
            // The next round's call may already be running without it: ask again so the agents see the news.
            restartWithInjection();
        },
        getWorld: () => liveGraph,
    };
}

/** One relation per id: an engine may propose the same tie twice in one round. */
function dedupeRelations(relations: readonly ExtractedRelation[]): ExtractedRelation[] {
    const seen = new Set<string>();
    return relations.filter((relation) => (seen.has(relation.id) ? false : (seen.add(relation.id), true)));
}

/**
 * Lights the author up and sends a token along the link to the agent it
 * answers. Two agents who talk for the first time get a dashed tie on the spot
 * (rallied or clashed, by whether their stances agree), so the world visibly
 * grows out of the conversation. Returns that new tie, if one was born.
 */
function pulse(graphApi: GraphApi<EntityCell, RelationCell>, post: Post, agents: readonly Agent[], posts: readonly Post[], relations: readonly ExtractedRelation[], signal: AbortSignal): ExtractedRelation | undefined {
    const author = agents.find((agent) => agent.id === post.agentId);
    if (!author) return undefined;
    const now = Date.now();
    graphApi.setCellData(author.entityId, (previous) => ({ ...previous, postCount: (typeof previous.postCount === 'number' ? previous.postCount : 0) + 1, lastPostAt: now, lastSentiment: post.sentiment }), TRANSIENT);
    if (!post.replyTo) return undefined;
    const target = posts.find((candidate) => candidate.id === post.replyTo);
    const targetAgent = target ? agents.find((agent) => agent.id === target.agentId) : undefined;
    if (!targetAgent || targetAgent.id === author.id) return undefined;
    let relation = relations.find((candidate) =>
        (candidate.source === author.entityId && candidate.target === targetAgent.entityId) ||
        (candidate.source === targetAgent.entityId && candidate.target === author.entityId));
    let born: ExtractedRelation | undefined;
    if (relation) {
        graphApi.setCellData(relation.id, (previous) => ({ ...previous, pulseAt: now, pulseFrom: author.entityId }), TRANSIENT);
    } else {
        born = { id: relationId(author.entityId, targetAgent.entityId), source: author.entityId, target: targetAgent.entityId, label: author.stance * targetAgent.stance >= 0 ? RALLIED_LABEL : CLASHED_LABEL, weight: CONVERSATION_WEIGHT };
        // One write: a `setCellData` in the same tick would find the new cell not committed yet.
        const cell = relationToCell(born);
        graphApi.setCell({ ...cell, data: { ...cell.data, pulseAt: now, pulseFrom: author.entityId }}, TRANSIENT);
        relation = born;
    }
    const { id } = relation;
    // Remove the token once it has played, so a link does not accumulate frozen SMIL nodes.
    setTimeout(() => {
        if (signal.aborted || !graphApi.graph.getCell(id)) return;
        graphApi.setCellData(id, (previous) => {
            const next = { ...previous };
            delete next.pulseAt;
            delete next.pulseFrom;
            return next;
        }, TRANSIENT);
    }, TOKEN_LIFETIME_MS);
    return born;
}

