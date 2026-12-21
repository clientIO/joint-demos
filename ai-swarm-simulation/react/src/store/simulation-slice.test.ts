import { describe, expect, it } from 'vitest';
import { simulationActions, simulationSlice } from './simulation-slice';

describe('simulation slice', () => {
    it('names the last finished round when a run is stopped mid-round', () => {
        let state = simulationSlice.reducer(undefined, simulationActions.started());
        for (let round = 1; round <= 5; round++) state = simulationSlice.reducer(state, simulationActions.roundFinished({ index: round, headline: 'h', mood: 0 }));
        state = simulationSlice.reducer(state, simulationActions.roundStarted(6));
        state = simulationSlice.reducer(state, simulationActions.stopped());
        expect(state.status).toBe('Stopped after round 5');
    });

    it('says only "Stopped" before any round finished', () => {
        const state = simulationSlice.reducer(simulationSlice.reducer(undefined, simulationActions.started()), simulationActions.stopped());
        expect(state.status).toBe('Stopped');
    });
});
