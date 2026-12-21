import { useEffect, useEffectEvent, useRef } from 'react';
import { useGraph } from '@joint/react-plus';
import { WORLD_AUTHOR_ID, canSpeakKind, isRunningPhase, type Agent, type EntityCell, type RelationCell } from '@/features/model';
import { applyDeltaToGraph } from '@/features/graph/apply-delta';
import { selectWorld } from '@/features/graph/world-from-cells';
import { loadSavedWorld, readWorldFile, scheduleSave, type SavedWorld } from '@/features/persistence';
import { cellsSelectors } from '@/store/cells-slice';
import { describeFailure, resolveEngine } from '@/features/engine/create-engine';
import { offlineEngine } from '@/features/engine/offline-engine';
import { runSimulation, type RunHandle } from '@/features/engine/run-simulation';
import type { RoundContext, SimulationEngine, WorldDelta } from '@/features/engine/types';
import { withLinkedPages } from '@/features/tools/web-tools';
import { simulationActions } from '@/store/simulation-slice';
import { monitorActions } from '@/store/monitor-slice';
import { store, useAppDispatch } from '@/store/store';
import { messageOf } from '@/features/errors';
import { plural } from '@/features/plural';

/** A survey question is quoted in the monitor up to this length. */
const LOGGED_QUESTION_LENGTH = 60;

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

    /**
     * A side call (interview, survey, merge, recast) replaces the one before
     * it: one controller, aborted by Stop, New world and Restore too.
     */
    const replaceSideCall = (): AbortController => {
        interviewRef.current?.abort();
        const controller = new AbortController();
        interviewRef.current = controller;
        return controller;
    };

    // Autosave: whenever a run settles (done or stopped) and whenever the world changes afterwards.
    useEffect(() => store.subscribe(() => {
        const state = store.getState();
        const { phase } = state.simulation;
        if (phase !== 'done' && phase !== 'stopped') return;
        // "New world" clears the canvas a moment before the phase leaves "done": an empty world is never saved over the last one.
        const cells = cellsSelectors.selectAll(state.cells);
        if (cells.length === 0) return;
        scheduleSave(state.simulation, cells);
    }), []);

    /** Puts a saved world back: the graph first (the mirror follows), then the simulation state. */
    const restoreWorld = (saved: SavedWorld, source: string) => {
        stopCurrent();
        graphApi.resetCells(saved.cells);
        dispatch(simulationActions.restored(saved.simulation));
        dispatch(simulationActions.worldMapped(saved.simulation.entityKinds));
        dispatch(monitorActions.logged({ level: 'info', text: `Opened the world from ${source} (saved ${new Date(saved.savedAt).toLocaleString()}): ${saved.simulation.agents.length} agents, ${plural(saved.simulation.forecasts.length, 'forecast')}` }));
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
                    resumeFrom: { graph: selectWorld(store.getState()), agents: next.agents, posts: next.posts, startRound: simulation.currentRound, isNewQuestion, research: next.research },
                });
                handleRef.current = handle;
            },
            (error: unknown) => {
                if (generation === generationRef.current) dispatch(simulationActions.failed(messageOf(error)));
            }
        );
    };

    return {
        askQuestion: (question, rounds) => resume(question, rounds, true),
        continueRounds: (rounds) => resume(store.getState().simulation.question, rounds, false),

        previewInformation: async(text) => {
            const controller = replaceSideCall();
            const engine = await resolveEngine();
            engineRef.current = engine;
            try {
                // With "Fetch pages" on, a pasted link brings its page along.
                const { tools } = store.getState().settings;
                const material = tools.fetch ? await withLinkedPages(text, controller.signal, (line, isFailure) => dispatch(monitorActions.logged({ level: isFailure ? 'warn' : 'info', text: line }))) : text;
                return await engine.mergeInformation(material, contextNow(controller.signal));
            } catch (error) {
                throw new Error(describeFailure(error), { cause: error });
            }
        },

        applyInformation: async(text, delta) => {
            const now = Date.now();
            const log = (message: string) => dispatch(monitorActions.logged({ level: 'ok', text: message }));
            applyDeltaToGraph(graphApi, delta, now);
            dispatch(simulationActions.informationAdded(text));
            dispatch(simulationActions.postAdded({ id: `post-info-${now}`, round: store.getState().simulation.currentRound, agentId: WORLD_AUTHOR_ID, text: delta.headline, sentiment: 0, createdAt: now }));
            log(`World updated: ${delta.newEntities.length} new, ${delta.updatedEntities.length} updated, ${delta.newRelations.length} new ties`);
            // New people and organisations get a voice too.
            const speakers = delta.newEntities.filter((entity) => canSpeakKind(entity.kind));
            if (speakers.length > 0) {
                const state = store.getState();
                // Stop, New world and Restore abort this (they abort `interviewRef`): late agents must not join another world.
                const controller = replaceSideCall();
                const cast = await engineRef.current.castAgents({ entities: speakers, relations: delta.newRelations }, state.simulation.seed, state.simulation.question, controller.signal);
                if (controller.signal.aborted) return;
                dispatch(simulationActions.agentsAdded(cast));
                graphApi.transaction(() => {
                    for (const agent of cast) graphApi.setCellData(agent.entityId, (previous) => ({ ...previous, isAgent: true, stance: agent.stance }), { skipHistory: true });
                });
                log(`${plural(cast.length, 'new agent', 'new agents')} joined the swarm`);
            }
        },

        survey: async(question) => {
            const controller = replaceSideCall();
            const engine = await resolveEngine();
            engineRef.current = engine;
            try {
                const answers = await engine.survey(question, contextNow(controller.signal));
                const { currentRound } = store.getState().simulation;
                dispatch(simulationActions.surveyed({ id: `survey-${Date.now()}`, question, round: currentRound, answers }));
                dispatch(monitorActions.logged({ level: 'ok', text: `Survey: ${answers.length} answers to “${question.slice(0, LOGGED_QUESTION_LENGTH)}”` }));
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
                    const { minRelations, minEntities } = store.getState().settings;
                    const handle = runSimulation({ engine, graphApi, dispatch, seed, question, totalRounds, minRelations, minEntities, describeFailure });
                    handleRef.current = handle;
                },
                // A missing key is our own message, not a provider response.
                (error: unknown) => {
                    if (generation === generationRef.current) dispatch(simulationActions.rejected(messageOf(error)));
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
            dispatch(monitorActions.wiped());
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
            const controller = replaceSideCall();
            try {
                return await engineRef.current.interview(agent, question, contextNow(controller.signal));
            } catch (error) {
                throw new Error(describeFailure(error), { cause: error });
            }
        },
    };
}
