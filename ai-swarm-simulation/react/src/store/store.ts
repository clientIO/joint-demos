import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import { cellsSlice } from './cells-slice';
import { simulationSlice } from './simulation-slice';
import { monitorSlice } from './monitor-slice';
import { settingsActions, settingsSlice, type SettingsState } from './settings-slice';

const rootReducer = combineReducers({
    cells: cellsSlice.reducer,
    simulation: simulationSlice.reducer,
    settings: settingsSlice.reducer,
    monitor: monitorSlice.reducer,
});

export type RootState = ReturnType<typeof rootReducer>;

const MASKED_KEYS: SettingsState['keys'] = { openrouter: '***', anthropic: '***', openai: '***' };

function isRootState(value: unknown): value is RootState {
    return typeof value === 'object' && value !== null && 'settings' in value;
}

export const store = configureStore({
    reducer: rootReducer,
    // The cells mirror is rewritten on every layout frame, and a big world holds thousands of agents and
    // posts: the dev-only deep checks would walk all of them on every dispatch (quadratic over a round).
    middleware: (getDefaultMiddleware) => getDefaultMiddleware({
        immutableCheck: { ignoredPaths: ['cells', 'simulation.posts', 'simulation.agents'] },
        serializableCheck: { ignoredPaths: ['cells', 'simulation.posts', 'simulation.agents'], ignoredActions: ['cells/applyDelta', 'simulation/postsAdded', 'simulation/agentsCast'] },
    }),
    // API keys never reach the Redux DevTools extension, even in development.
    devTools: import.meta.env.DEV
        ? {
            stateSanitizer: (state) => (isRootState(state) ? { ...state, settings: { ...state.settings, keys: MASKED_KEYS }} : state),
            actionSanitizer: (action) => (settingsActions.keyChanged.match(action) ? { ...action, payload: { ...action.payload, key: '***' }} : action),
        }
        : false,
});
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
