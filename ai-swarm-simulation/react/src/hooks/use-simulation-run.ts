import { useEffect, useEffectEvent, useRef } from 'react';
import { useGraph } from '@joint/react-plus';
import { WORLD_AUTHOR_ID, canSpeakKind, isRunningPhase, type Agent, type EntityCell, type RelationCell } from '@/features/model';
import { entityToCellNear, relationToCell } from '@/features/graph/cells';
import { selectWorld } from '@/features/graph/world-from-cells';
import { loadSavedWorld, readWorldFile, scheduleSave, type SavedWorld } from '@/features/persistence';
import { cellsSelectors } from '@/store/cells-slice';
import type { WorldDelta } from '@/features/engine/types';
import { offlineEngine } from '@/features/engine/offline-engine';
import { runSimulation, type RunHandle } from '@/features/engine/run-simulation';
import type { RoundContext, SimulationEngine } from '@/features/engine/types';
import { describeError, redactKeys } from '@/features/llm/models';
import { simulationActions } from '@/store/simulation-slice';
import { monitorActions } from '@/store/monitor-slice';
import { store, useAppDispatch } from '@/store/store';
import type { Provider } from '@/store/settings-slice';

export interface SimulationControls {
    readonly run: () => void;
    readonly stop: () => void;
    /** Stops any run and clears the world (graph first; the mirror follows through the delta). */
    readonly reset: () => void;
    readonly inject: (headline: string) => void;
    /** Asks an agent a question in character, using the engine the run used. */
    readonly interview: (agent: Agent, question: string) => Promise<string>;
    /** A new question on the same world: agents take positions again, then more rounds and a new forecast. */
    readonly askQuestion: (question: string, rounds: number) => void;
    /** More rounds on the current question, then a refreshed forecast. */
    readonly continueRounds: (rounds: number) => void;
    /** Reads new information against the world and returns what it would change, without applying it. */
    readonly previewInformation: (text: string) => Promise<WorldDelta>;
    /** Applies a previewed change: births, updates and ties land on the canvas; the text joins the story. */
    readonly applyInformation: (text: string, delta: WorldDelta) => Promise<void>;
    /** Asks every agent the same question. */
    readonly survey: (question: string) => Promise<void>;
    /** Brings back the world saved in this browser (graph first, then the simulation state). */
    readonly restore: () => void;
    /** Opens a `.foresight.json` world file; rejects with a readable message if the file is not one. */
    readonly openWorldFile: (file: File) => Promise<void>;
}

/**
 * How many calls one step may run at once. Free OpenRouter keys are capped per
 * minute and per day by request count, so they split work less.
 */
const PARALLEL_CALLS: Readonly<Record<Provider, number>> = { offline: 1, openrouter: 2, anthropic: 3, openai: 3 };

/**
 * The AI SDK (and zod) load only when a model provider is chosen, so the
 * built-in engine never pays for them.
 */
async function resolveEngine(isCurrent: () => boolean = () => true): Promise<SimulationEngine> {
    const { settings } = store.getState();
    if (settings.provider === 'offline') return offlineEngine;
    const [{ createModels }, { createLlmEngine }] = await Promise.all([
        import('@/features/llm/provider'),
        import('@/features/engine/llm-engine'),
    ]);
    const models = createModels(settings);
    if (models.length === 0) return offlineEngine;
    // A stopped run's calls settle after the next run started: their events must not touch its monitor.
    return createLlmEngine(models, {
        info: (text) => {
            if (isCurrent()) store.dispatch(monitorActions.logged({ level: 'info', text }));
        },
        warn: (text) => {
            if (isCurrent()) store.dispatch(monitorActions.logged({ level: 'warn', text }));
        },
        modelCall: (label, modelId) => {
            if (!isCurrent()) return;
            store.dispatch(monitorActions.logged({ level: 'model', text: `${label}: asking ${modelId}` }));
            store.dispatch(monitorActions.stepStarted(`${label} · ${modelId}`));
            store.dispatch(simulationActions.noticed(`${label}: waiting for ${modelId}`));
        },
        modelDone: (label, modelId, ms, tokens, outcome) => {
            if (!isCurrent()) return;
            if (outcome === 'answered') store.dispatch(monitorActions.logged({ level: 'ok', text: `${label}: ${modelId} answered in ${(ms / 1000).toFixed(1)} s${tokens ? ` · ${tokens.toLocaleString()} tokens` : ''}` }));
            store.dispatch(monitorActions.stepEnded(outcome === 'answered' ? tokens : 0));
        },
    }, PARALLEL_CALLS[settings.provider]);
}

/** Provider-aware, key-redacted message for anything a run or an interview throws. */
function describeFailure(error: unknown): string {
    const { provider, keys } = store.getState().settings;
    return redactKeys(describeError(error, provider), Object.values(keys));
}

/**
 * Owns the lifecycle of a run: builds the engine from the current settings,
 * hands the orchestrator the graph API and the dispatcher, and stops a run (and
 * any in-flight interview) on unmount. Must be rendered inside `<Diagram>`.
 */
export function useSimulationRun(): SimulationControls {
    const dispatch = useAppDispatch();
    const graphApi = useGraph<EntityCell, RelationCell>();
    const handleRef = useRef<RunHandle | null>(null);
    const engineRef = useRef<SimulationEngine>(offlineEngine);
    const interviewRef = useRef<AbortController | null>(null);
    // Bumped by run() and stop(): an engine that resolves for an older generation is ignored.
    const generationRef = useRef(0);

    const stopCurrent = () => {
        generationRef.current += 1;
        handleRef.current?.stop();
        handleRef.current = null;
        interviewRef.current?.abort();
        dispatch(monitorActions.stepsCancelled());
    };

    const stopOnUnmount = useEffectEvent(() => stopCurrent());
    useEffect(() => () => stopOnUnmount(), []);

    // Autosave: whenever a run settles (done or stopped) and whenever the world changes afterwards.
    useEffect(() => store.subscribe(() => {
        const state = store.getState();
        const { phase } = state.simulation;
        if (phase !== 'done' && phase !== 'stopped') return;
        scheduleSave(state.simulation, cellsSelectors.selectAll(state.cells));
    }), []);

    /** Puts a saved world back: the graph first (the mirror follows), then the simulation state. */
    const restoreWorld = (saved: SavedWorld, source: string) => {
        stopCurrent();
        graphApi.resetCells(saved.cells);
        dispatch(simulationActions.restored(saved.simulation));
        dispatch(simulationActions.worldMapped(saved.simulation.entityKinds));
        dispatch(monitorActions.logged({ level: 'info', text: `Opened the world from ${source} (saved ${new Date(saved.savedAt).toLocaleString()}): ${saved.simulation.agents.length} agents, ${saved.simulation.forecasts.length} ${saved.simulation.forecasts.length === 1 ? 'forecast' : 'forecasts'}` }));
    };

    /** The world and the conversation as they stand, for engine calls outside a run. */
    const contextNow = (signal: AbortSignal): RoundContext => {
        const state = store.getState();
        const { simulation } = state;
        return {
            round: simulation.currentRound,
            totalRounds: simulation.totalRounds,
            question: simulation.question,
            seed: simulation.seed,
            graph: selectWorld(state),
            agents: simulation.agents,
            posts: simulation.posts,
            injectedEvents: [],
            signal,
        };
    };

    /** Starts rounds on the existing world: a new question re-takes positions first. */
    const resume = (question: string, rounds: number, isNewQuestion: boolean) => {
        stopCurrent();
        const generation = generationRef.current;
        const state = store.getState();
        const { simulation } = state;
        if (simulation.agents.length === 0) return;
        dispatch(simulationActions.resumed({ question, addedRounds: rounds, isNewQuestion }));
        if (isNewQuestion) {
            dispatch(simulationActions.postAdded({ id: `post-question-${Date.now()}`, round: simulation.currentRound, agentId: WORLD_AUTHOR_ID, text: `New question for the swarm: ${question}`, sentiment: 0, createdAt: Date.now() }));
        }
        void resolveEngine(() => generation === generationRef.current).then(
            (engine) => {
                if (generation !== generationRef.current) return;
                engineRef.current = engine;
                const next = store.getState().simulation;
                const handle = runSimulation({
                    engine,
                    graphApi,
                    dispatch,
                    seed: next.seed,
                    question,
                    totalRounds: next.totalRounds,
                    describeFailure,
                    resumeFrom: { graph: selectWorld(store.getState()), agents: next.agents, posts: next.posts, startRound: simulation.currentRound, isNewQuestion },
                });
                handleRef.current = handle;
            },
            (error: unknown) => {
                if (generation === generationRef.current) dispatch(simulationActions.failed(error instanceof Error ? error.message : String(error)));
            }
        );
    };

    return {
        askQuestion: (question, rounds) => resume(question, rounds, true),
        continueRounds: (rounds) => resume(store.getState().simulation.question, rounds, false),

        previewInformation: async(text) => {
            const controller = new AbortController();
            interviewRef.current?.abort();
            interviewRef.current = controller;
            const engine = await resolveEngine();
            engineRef.current = engine;
            try {
                return await engine.mergeInformation(text, contextNow(controller.signal));
            } catch (error) {
                throw new Error(describeFailure(error), { cause: error });
            }
        },

        applyInformation: async(text, delta) => {
            const { graph } = graphApi;
            const now = Date.now();
            const log = (message: string) => dispatch(monitorActions.logged({ level: 'ok', text: message }));
            // Births appear beside the entities they relate to; the force layout settles them in.
            const anchorFor = (entityId: string) => {
                const neighbourIds = delta.newRelations.filter((relation) => relation.source === entityId || relation.target === entityId).map((relation) => (relation.source === entityId ? relation.target : relation.source));
                const points = neighbourIds.flatMap((id) => {
                    const cell = graph.getCell(id);
                    return cell?.isElement() ? [cell.getBBox().center()] : [];
                });
                if (points.length === 0) return { x: 800, y: 500 };
                return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
            };
            graphApi.transaction(() => {
                for (const entity of delta.updatedEntities) {
                    graphApi.setCellData(entity.id, (previous) => ({ ...previous, summary: entity.summary, stance: entity.stance, lastPostAt: now }), { skipHistory: true });
                }
                delta.newEntities.forEach((entity, index) => {
                    graphApi.setCell(entityToCellNear(entity, index, anchorFor(entity.id), false));
                });
                for (const relation of delta.newRelations) graphApi.setCell(relationToCell(relation));
            });
            dispatch(simulationActions.informationAdded(text));
            dispatch(simulationActions.postAdded({ id: `post-info-${now}`, round: store.getState().simulation.currentRound, agentId: WORLD_AUTHOR_ID, text: delta.headline, sentiment: 0, createdAt: now }));
            log(`World updated: ${delta.newEntities.length} new, ${delta.updatedEntities.length} updated, ${delta.newRelations.length} new ties`);
            // New people and organisations get a voice too.
            const speakers = delta.newEntities.filter((entity) => canSpeakKind(entity.kind));
            if (speakers.length > 0) {
                const state = store.getState();
                // Stop, New world and Restore abort this (they abort `interviewRef`): late agents must not join another world.
                const controller = new AbortController();
                interviewRef.current?.abort();
                interviewRef.current = controller;
                const cast = await engineRef.current.castAgents({ entities: speakers, relations: delta.newRelations }, state.simulation.seed, state.simulation.question, controller.signal);
                if (controller.signal.aborted) return;
                dispatch(simulationActions.agentsAdded(cast));
                graphApi.transaction(() => {
                    for (const agent of cast) graphApi.setCellData(agent.entityId, (previous) => ({ ...previous, isAgent: true, stance: agent.stance }), { skipHistory: true });
                });
                log(`${cast.length} new ${cast.length === 1 ? 'agent joined' : 'agents joined'} the swarm`);
            }
        },

        survey: async(question) => {
            const controller = new AbortController();
            interviewRef.current?.abort();
            interviewRef.current = controller;
            const engine = await resolveEngine();
            engineRef.current = engine;
            try {
                const answers = await engine.survey(question, contextNow(controller.signal));
                const { currentRound } = store.getState().simulation;
                dispatch(simulationActions.surveyed({ id: `survey-${Date.now()}`, question, round: currentRound, answers }));
                dispatch(monitorActions.logged({ level: 'ok', text: `Survey: ${answers.length} answers to “${question.slice(0, 60)}”` }));
            } catch (error) {
                throw new Error(describeFailure(error), { cause: error });
            }
        },

        run: () => {
            // A replaced run aborts silently; only a user stop reports "stopped".
            stopCurrent();
            const generation = generationRef.current;
            const { seed, question, totalRounds } = store.getState().simulation;
            if (!seed.trim() || !question.trim()) {
                dispatch(simulationActions.rejected('Add a seed story and a question first.'));
                return;
            }
            // Leave the composer at once, so a second click cannot start a second run while the engine loads.
            dispatch(simulationActions.started());
            const { provider, model } = store.getState().settings;
            dispatch(monitorActions.logged({ level: 'info', text: provider === 'offline' ? 'Engine: built-in (deterministic, no network)' : `Engine: ${provider} · ${model}` }));
            void resolveEngine(() => generation === generationRef.current).then(
                (engine) => {
                    if (generation !== generationRef.current) return;
                    engineRef.current = engine;
                    const handle = runSimulation({ engine, graphApi, dispatch, seed, question, totalRounds, describeFailure });
                    handleRef.current = handle;
                },
                // A missing key is our own message, not a provider response.
                (error: unknown) => {
                    if (generation === generationRef.current) dispatch(simulationActions.rejected(error instanceof Error ? error.message : String(error)));
                }
            );
        },
        stop: () => {
            if (!handleRef.current) return;
            stopCurrent();
            if (isRunningPhase(store.getState().simulation.phase)) {
                dispatch(simulationActions.stopped());
                dispatch(monitorActions.logged({ level: 'warn', text: 'Stopped by you' }));
            }
        },
        reset: () => {
            stopCurrent();
            graphApi.resetCells([]);
            // The autosaved world stays until the next finished run replaces it, so "New world" loses nothing.
            dispatch(simulationActions.reset());
        },
        restore: () => {
            const saved = loadSavedWorld();
            if (saved) restoreWorld(saved, 'this browser');
        },
        openWorldFile: async(file) => {
            restoreWorld(await readWorldFile(file), file.name);
        },
        inject: (headline) => handleRef.current?.inject(headline),
        interview: async(agent, question) => {
            interviewRef.current?.abort();
            const controller = new AbortController();
            interviewRef.current = controller;
            try {
                return await engineRef.current.interview(agent, question, contextNow(controller.signal));
            } catch (error) {
                throw new Error(describeFailure(error), { cause: error });
            }
        },
    };
}
