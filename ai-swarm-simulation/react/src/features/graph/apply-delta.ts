import type { GraphApi } from '@joint/react-plus';
import type { WorldDelta } from '@/features/engine/types';
import type { EntityCell, RelationCell } from '@/features/model';
import { GRAVITY_CENTER, entityToCellNear, relationToCell } from './cells';

/** Writes to the canvas that stay off any undo stack. */
const TRANSIENT = { skipHistory: true } as const;

/**
 * Puts a merge onto the canvas in one transaction: entities the information
 * named get their new summary and stance (and a pulse), births appear beside
 * the entities they relate to (the force layout settles them in), and the new
 * ties land last, once both of their ends exist.
 */
export function applyDeltaToGraph(graphApi: GraphApi<EntityCell, RelationCell>, delta: WorldDelta, now: number): void {
    const { graph } = graphApi;
    const anchorFor = (entityId: string) => {
        const neighbourIds = delta.newRelations
            .filter((relation) => relation.source === entityId || relation.target === entityId)
            .map((relation) => (relation.source === entityId ? relation.target : relation.source));
        const points = neighbourIds.flatMap((id) => {
            const cell = graph.getCell(id);
            return cell?.isElement() ? [cell.getBBox().center()] : [];
        });
        if (points.length === 0) return GRAVITY_CENTER;
        return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
    };
    graphApi.transaction(() => {
        for (const entity of delta.updatedEntities) {
            graphApi.setCellData(entity.id, (previous) => ({ ...previous, summary: entity.summary, stance: entity.stance, lastPostAt: now }), TRANSIENT);
        }
        delta.newEntities.forEach((entity, index) => {
            graphApi.setCell(entityToCellNear(entity, index, anchorFor(entity.id), false));
        });
        for (const relation of delta.newRelations) graphApi.setCell(relationToCell(relation));
    });
}
