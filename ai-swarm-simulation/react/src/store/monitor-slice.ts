import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

export type MonitorLevel = 'info' | 'model' | 'warn' | 'ok';

export interface MonitorEntry {
    readonly id: number;
    readonly at: number;
    readonly level: MonitorLevel;
    readonly text: string;
}

export interface MonitorState {
    readonly entries: readonly MonitorEntry[];
    /** When the step in progress started, for the live elapsed counter; null when idle. */
    readonly stepStartedAt: number | null;
    readonly stepLabel: string;
    /** Model calls in flight right now (a step may run several in parallel). */
    readonly inFlight: number;
    readonly isOpen: boolean;
    /** Tokens the model calls of this session reported so far (0 for the built-in engine). */
    readonly tokens: number;
    readonly modelCalls: number;
}

/** Older entries scroll off; the monitor is a window, not an archive. */
const MAX_ENTRIES = 200;

const initialState: MonitorState = { entries: [], stepStartedAt: null, stepLabel: '', inFlight: 0, isOpen: false, tokens: 0, modelCalls: 0 };

let nextId = 1;

export const monitorSlice = createSlice({
    name: 'monitor',
    initialState,
    reducers: {
        logged(state, { payload }: PayloadAction<{ level: MonitorLevel; text: string }>) {
            state.entries.push({ id: nextId++, at: Date.now(), level: payload.level, text: payload.text });
            if (state.entries.length > MAX_ENTRIES) state.entries.splice(0, state.entries.length - MAX_ENTRIES);
        },
        /** A step that may take a while began (a model call); the UI counts seconds until the next step or `stepEnded`. */
        stepStarted(state, { payload }: PayloadAction<string>) {
            // Parallel calls share one timer: it counts from the first call of the batch.
            if (state.inFlight === 0) state.stepStartedAt = Date.now();
            state.inFlight += 1;
            state.stepLabel = payload;
        },
        /** One call ended (with the tokens it reported, if it answered). */
        stepEnded(state, { payload }: PayloadAction<number>) {
            state.inFlight = Math.max(0, state.inFlight - 1);
            if (state.inFlight === 0) {
                state.stepStartedAt = null;
                state.stepLabel = '';
            }
            if (payload) {
                state.tokens += payload;
                state.modelCalls += 1;
            }
        },
        /** The run stopped: whatever was in flight no longer counts. */
        stepsCancelled(state) {
            state.inFlight = 0;
            state.stepStartedAt = null;
            state.stepLabel = '';
        },
        toggled(state, { payload }: PayloadAction<boolean | undefined>) {
            state.isOpen = payload ?? !state.isOpen;
        },
        cleared: () => ({ ...initialState, isOpen: true }),
        /** A new world: the old log goes, the monitor stays open or closed as it was. */
        wiped: (state) => ({ ...initialState, isOpen: state.isOpen }),
    },
});

export const monitorActions = monitorSlice.actions;
