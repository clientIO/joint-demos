import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Agent, EntityKind, Forecast, Post, Report, RoundSummary, SimulationPhase, Survey } from '@/features/model';
import { SCENARIOS } from '@/features/engine/scenarios';

export interface SimulationState {
    readonly phase: SimulationPhase;
    /** What the user wants the swarm to figure out. */
    readonly question: string;
    readonly seed: string;
    readonly totalRounds: number;
    readonly currentRound: number;
    readonly agents: readonly Agent[];
    /** Entity kinds present in the mapped world, in canonical order (feeds the legend). */
    readonly entityKinds: readonly EntityKind[];
    readonly posts: readonly Post[];
    readonly rounds: readonly RoundSummary[];
    /** Every forecast of this world, newest first: the list is the only record; the latest is `forecasts[0]`. */
    readonly forecasts: readonly Forecast[];
    readonly surveys: readonly Survey[];
    /** Rounds already simulated when the current run began (a continuation or a new question). */
    readonly roundOffset: number;
    readonly error: string | null;
    /** Short live status line ("Casting 6 agents…"). */
    readonly status: string;
}

/** The first bundled scenario is preloaded so the first click can already run. */
const [DEFAULT_SCENARIO] = SCENARIOS;

const initialState: SimulationState = {
    phase: 'idle',
    question: DEFAULT_SCENARIO.question,
    seed: DEFAULT_SCENARIO.seed,
    totalRounds: 4,
    currentRound: 0,
    agents: [],
    entityKinds: [],
    posts: [],
    rounds: [],
    forecasts: [],
    surveys: [],
    roundOffset: 0,
    error: null,
    status: '',
};

export const simulationSlice = createSlice({
    name: 'simulation',
    initialState,
    reducers: {
        setSeed(state, { payload }: PayloadAction<string>) {
            state.seed = payload;
            state.error = null;
        },
        setQuestion(state, { payload }: PayloadAction<string>) {
            state.question = payload;
        },
        setTotalRounds(state, { payload }: PayloadAction<number>) {
            state.totalRounds = payload;
        },
        started(state) {
            return { ...initialState, seed: state.seed, question: state.question, totalRounds: state.totalRounds, phase: 'extracting', status: 'Reading the story…' };
        },
        /** Keeps the world and the feed; asks a new question or adds rounds to the current one. */
        resumed(state, { payload }: PayloadAction<{ question: string; addedRounds: number; isNewQuestion: boolean }>) {
            state.question = payload.question;
            state.roundOffset = state.currentRound;
            state.totalRounds = state.currentRound + payload.addedRounds;
            state.phase = payload.isNewQuestion ? 'casting' : 'simulating';
            state.status = payload.isNewQuestion ? 'Taking positions on the new question' : `Continuing for ${payload.addedRounds} more rounds`;
            state.error = null;
        },
        /** Text was merged into the world: it becomes part of the story every later step reads. */
        informationAdded(state, { payload }: PayloadAction<string>) {
            state.seed = `${state.seed.trim()}\n\n${payload.trim()}`;
        },
        agentsAdded(state, { payload }: PayloadAction<readonly Agent[]>) {
            return { ...state, agents: [...state.agents, ...payload] };
        },
        surveyed(state, { payload }: PayloadAction<Survey>) {
            return { ...state, surveys: [payload, ...state.surveys] };
        },
        phaseChanged(state, { payload }: PayloadAction<{ phase: SimulationPhase; status: string }>) {
            state.phase = payload.phase;
            state.status = payload.status;
        },
        /** A side note on the status line that does not change the phase (e.g. a model fallback). */
        noticed(state, { payload }: PayloadAction<string>) {
            state.status = payload;
        },
        worldMapped(state, { payload }: PayloadAction<readonly EntityKind[]>) {
            return { ...state, entityKinds: payload };
        },
        agentsCast(state, { payload }: PayloadAction<readonly Agent[]>) {
            return { ...state, agents: payload };
        },
        roundStarted(state, { payload }: PayloadAction<number>) {
            state.currentRound = payload;
            state.phase = 'simulating';
            state.status = `Round ${payload} of ${state.totalRounds}`;
        },
        /** A new question on the same world: stances are re-taken and old rounds stay in the history. */
        recast(state, { payload }: PayloadAction<readonly Agent[]>) {
            return { ...state, agents: payload };
        },
        postAdded(state, { payload }: PayloadAction<Post>) {
            state.posts.push(payload);
        },
        roundFinished(state, { payload }: PayloadAction<RoundSummary>) {
            state.rounds.push(payload);
        },
        reportReady(state, { payload }: PayloadAction<Report>) {
            const forecast: Forecast = { id: `forecast-${state.forecasts.length + 1}`, question: state.question, report: payload, fromRound: state.roundOffset + 1, toRound: state.currentRound };
            return { ...state, phase: 'done', status: 'Forecast ready', forecasts: [forecast, ...state.forecasts] };
        },
        /** The run could not start (no key, empty seed): stay on the composer and show why. */
        rejected(state, { payload }: PayloadAction<string>) {
            state.phase = 'idle';
            state.status = '';
            state.error = payload;
        },
        /** The user stopped the run: nothing is lost, nothing is wrong. */
        stopped(state) {
            state.phase = 'stopped';
            state.status = state.currentRound > 0 ? `Stopped after round ${state.currentRound}` : 'Stopped';
        },
        failed(state, { payload }: PayloadAction<string>) {
            state.phase = 'error';
            state.error = payload;
            state.status = 'Run failed';
        },
        reset: (state) => ({ ...initialState, seed: state.seed, question: state.question, totalRounds: state.totalRounds }),
        /** A world saved earlier in this browser comes back as it was left. */
        restored: (_state, { payload }: PayloadAction<SimulationState>) => ({ ...initialState, ...payload, phase: payload.forecasts.length > 0 ? 'done' : 'stopped', status: payload.forecasts.length > 0 ? 'Forecast ready' : 'World restored', error: null }),
    },
});

export const simulationActions = simulationSlice.actions;
