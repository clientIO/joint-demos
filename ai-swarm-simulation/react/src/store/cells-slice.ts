import { createEntityAdapter, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { CellId } from '@joint/react-plus';
import type { SwarmCell } from '@/features/model';

/**
 * Serializable mirror of `<Diagram onIncrementalCellsChange>`: the graph owns
 * the cells, every commit forwards its `added` / `changed` / `removed` delta and
 * the reducer applies just that delta (Maps/Sets become arrays at the boundary).
 */
export interface CellsDelta {
    readonly added: readonly SwarmCell[];
    readonly changed: readonly SwarmCell[];
    readonly removed: readonly CellId[];
}

const adapter = createEntityAdapter<SwarmCell, CellId>({ selectId: (cell) => cell.id ?? '' });

export const cellsSlice = createSlice({
    name: 'cells',
    initialState: adapter.getInitialState(),
    reducers: {
        applyDelta(state, { payload }: PayloadAction<CellsDelta>) {
            if (payload.removed.length > 0) adapter.removeMany(state, payload.removed);
            if (payload.added.length > 0) adapter.setMany(state, payload.added);
            // Replace, not merge: a top-level key the graph dropped must not linger in the mirror.
            if (payload.changed.length > 0) adapter.setMany(state, payload.changed);
        },
    },
});

export const { applyDelta } = cellsSlice.actions;
export const cellsSelectors = adapter.getSelectors();
