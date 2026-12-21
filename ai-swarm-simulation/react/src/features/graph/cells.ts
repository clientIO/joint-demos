import { CLASHED_LABEL, RALLIED_LABEL, type EntityCell, type RelationCell } from '@/features/model';
import type { ExtractedEntity, ExtractedRelation } from '@/features/engine/types';

/** Node diameter range, driven by influence. */
const MIN_DIAMETER = 44;
const MAX_DIAMETER = 92;
/** Where new nodes are born: the gravity centre of the force layout. */
export const GRAVITY_CENTER = { x: 800, y: 500 } as const;
/** Birth offset so simultaneous nodes do not stack exactly (the simulation separates them). */
const BIRTH_SPREAD = 60;
/** Consecutive births never line up on one ray. */
const GOLDEN_ANGLE_RADIANS = Math.PI * (3 - Math.sqrt(5));

function entityDiameter(influence: number): number {
    return Math.round(MIN_DIAMETER + (MAX_DIAMETER - MIN_DIAMETER) * Math.max(0, Math.min(1, influence)));
}

/** Builds the graph record of an entity. Position is near the centre; the force layout takes it from there. */
export function entityToCell(entity: ExtractedEntity, index: number, isAgent: boolean): EntityCell {
    const diameter = entityDiameter(entity.influence);
    const angle = index * GOLDEN_ANGLE_RADIANS;
    return {
        id: entity.id,
        type: 'element',
        position: {
            x: GRAVITY_CENTER.x + Math.cos(angle) * BIRTH_SPREAD * Math.sqrt(index + 1) - diameter / 2,
            y: GRAVITY_CENTER.y + Math.sin(angle) * BIRTH_SPREAD * Math.sqrt(index + 1) - diameter / 2,
        },
        size: { width: diameter, height: diameter },
        z: 2,
        data: {
            name: entity.name,
            kind: entity.kind,
            summary: entity.summary,
            influence: entity.influence,
            isAgent,
            stance: entity.stance,
            postCount: 0,
        },
    };
}

/** Links the conversation created (not the seed story) are dashed and tinted by the camp (CSS classes in index.css). */
const CONVERSATION_CLASS: Readonly<Record<string, string>> = { [RALLIED_LABEL]: 'link-rallied', [CLASHED_LABEL]: 'link-clashed' };

/** A node born into an existing world appears beside the entities it relates to, not at the centre. */
export function entityToCellNear(entity: ExtractedEntity, index: number, anchor: { readonly x: number; readonly y: number }, isAgent: boolean): EntityCell {
    const cell = entityToCell(entity, index, isAgent);
    const radius = entityDiameter(entity.influence) / 2;
    const angle = index * GOLDEN_ANGLE_RADIANS;
    return { ...cell, position: { x: anchor.x + Math.cos(angle) * BIRTH_SPREAD - radius, y: anchor.y + Math.sin(angle) * BIRTH_SPREAD - radius }};
}

/** A relation as a link cell: conversation ties (rallied, clashed) are dashed and coloured by their class. */
export function relationToCell(relation: ExtractedRelation): RelationCell {
    const conversationClass = CONVERSATION_CLASS[relation.label];
    return {
        id: relation.id,
        type: 'link',
        source: { id: relation.source },
        target: { id: relation.target },
        z: 1,
        data: { label: relation.label, weight: relation.weight },
        style: { width: 1 + relation.weight * 1.5, targetMarker: 'none', ...(conversationClass ? { dasharray: '4,5', className: conversationClass } : {}) },
    };
}
