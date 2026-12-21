import { createSelector } from '@reduxjs/toolkit';
import type { ExtractedEntity, ExtractedRelation, WorldGraph } from '@/features/engine/types';
import type { EntityKind } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import type { RootState } from '@/store/store';

/**
 * The world as the engines see it, rebuilt from the graph mirror: the graph is
 * the source of truth, so anything merged, born or dragged in is included.
 * Positions change every frame, so the result is compared by value.
 */
export const selectWorld = createSelector(
    [(state: RootState) => cellsSelectors.selectAll(state.cells)],
    (cells): WorldGraph => {
        const entities: ExtractedEntity[] = [];
        const relations: ExtractedRelation[] = [];
        for (const cell of cells) {
            if (cell.id === undefined) continue;
            if (cell.type === 'element') {
                const { name, kind, summary, influence, stance } = cell.data;
                entities.push({ id: String(cell.id), name, kind, summary, influence, stance });
            } else if (cell.source?.id !== undefined && cell.target?.id !== undefined) {
                relations.push({ id: String(cell.id), source: String(cell.source.id), target: String(cell.target.id), label: cell.data.label, weight: cell.data.weight });
            }
        }
        return { entities, relations };
    },
    { memoizeOptions: { resultEqualityCheck: isSameWorld }}
);

function isSameWorld(a: WorldGraph, b: WorldGraph): boolean {
    if (a.entities.length !== b.entities.length || a.relations.length !== b.relations.length) return false;
    for (const [index, entity] of a.entities.entries()) {
        const other = b.entities[index];
        if (entity.id !== other.id || entity.name !== other.name || entity.kind !== other.kind || entity.stance !== other.stance || entity.summary !== other.summary || entity.influence !== other.influence) return false;
    }
    for (const [index, relation] of a.relations.entries()) {
        const other = b.relations[index];
        if (relation.id !== other.id || relation.label !== other.label || relation.weight !== other.weight || relation.source !== other.source || relation.target !== other.target) return false;
    }
    return true;
}

/** Entity ids grouped by kind, for the legend's select-by-kind toggles. Value-stable: built on `selectWorld`. */
export const selectIdsByKind = createSelector([selectWorld], (world): ReadonlyMap<EntityKind, readonly string[]> => {
    const byKind = new Map<EntityKind, string[]>();
    for (const entity of world.entities) byKind.set(entity.kind, [...(byKind.get(entity.kind) ?? []), entity.id]);
    return byKind;
});
