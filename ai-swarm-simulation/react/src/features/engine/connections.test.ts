import { describe, expect, it } from 'vitest';
import { withMinimumEntities, withMinimumRelations } from './connections';
import type { ExtractedEntity, WorldGraph } from './types';

const entity = (id: string, name: string, kind: ExtractedEntity['kind'], stance = 0): ExtractedEntity => ({ id, name, kind, summary: '', influence: 0.5, stance });

const graph: WorldGraph = {
    entities: [entity('ana', 'Ana Ruiz', 'person', 0.6), entity('bo', 'Bo Lind', 'person', -0.4), entity('acme', 'Acme Corp', 'organization', 0.5), entity('dock', 'Old Dock', 'place')],
    relations: [{ id: 'rel-acme|ana', source: 'ana', target: 'acme', label: 'works at', weight: 0.6 }],
};
const seed = 'Ana Ruiz runs Acme Corp. Bo Lind protested at the Old Dock. Acme Corp wants the Old Dock.';

describe('withMinimumRelations', () => {
    it('leaves a world that already has enough ties untouched', () => {
        expect(withMinimumRelations(graph, seed, 1)).toBe(graph);
    });

    it('tops up to the minimum, story co-mentions first, without duplicating ties', () => {
        const result = withMinimumRelations(graph, seed, 3);
        expect(result.relations).toHaveLength(3);
        expect(new Set(result.relations.map((relation) => relation.id)).size).toBe(3);
        expect(result.relations.slice(1).map((relation) => relation.label)).toEqual(['mentioned with', 'mentioned with']);
    });

    it('labels inferred ties between speakers by their stances', () => {
        const result = withMinimumRelations(graph, '', 6);
        const speakers = result.relations.find((relation) => relation.id === 'rel-ana|bo');
        expect(speakers?.label).toBe('at odds with');
    });

    it('stops at the number of possible pairs', () => {
        expect(withMinimumRelations(graph, seed, 100).relations).toHaveLength(6);
    });

    it('spreads new ties to the least-connected nodes first', () => {
        const result = withMinimumRelations(graph, '', 3);
        const touched = new Set(result.relations.slice(1).flatMap((relation) => [relation.source, relation.target]));
        expect(touched.has('bo') && touched.has('dock')).toBe(true);
    });
});

describe('withMinimumEntities', () => {
    it('leaves a world that is big enough untouched', () => {
        expect(withMinimumEntities(graph, seed, 'q', 4)).toBe(graph);
    });

    it('adds members of the public tied to places and organisations, with unique ids', () => {
        const result = withMinimumEntities(graph, '', 'q', 9);
        expect(result.entities).toHaveLength(9);
        expect(new Set(result.entities.map((entity) => entity.id)).size).toBe(9);
        const crowd = result.entities.slice(4);
        expect(crowd.every((entity) => entity.kind === 'person')).toBe(true);
        expect(crowd.map((entity) => entity.name)).toContain('Old Dock resident');
        expect(crowd.map((entity) => entity.name)).toContain('Acme Corp member 2');
        expect(result.relations.filter((relation) => relation.label === 'lives in' || relation.label === 'member of')).toHaveLength(5);
    });

    it('takes further actors the story names before inventing a crowd', () => {
        const story = `${seed} Mayor Clara Voss said the Harbour Trust would fund it. Clara Voss repeated it twice.`;
        const names = withMinimumEntities(graph, story, 'q', 5).entities.map((entity) => entity.name);
        expect(names).toContain('Clara Voss');
    });

    it('grows a world of 10 000 nodes and 20 000 ties in well under a second', () => {
        const start = performance.now();
        const big = withMinimumRelations(withMinimumEntities(graph, seed, 'q', 10_000), seed, 20_000);
        expect(big.entities).toHaveLength(10_000);
        expect(big.relations.length).toBeGreaterThanOrEqual(20_000);
        expect(performance.now() - start).toBeLessThan(1000);
    });
});
