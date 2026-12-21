import { canSpeakKind, relationId, type EntityKind } from '@/features/model';
import { hashSeed } from './prng';
import { extractWorldGraph, slug } from './text-extract';
import type { ExtractedEntity, ExtractedRelation, WorldGraph } from './types';

/**
 * How big a world gets. A model (or the bundled map) may come back smaller
 * than asked; these top it up deterministically so a high setting really
 * yields a dense, MiroFish-like web: more nodes first, then more ties.
 */

/** Defaults keep a world readable; raise them for a complex one. */
export const DEFAULT_MIN_ENTITIES = 12;
export const DEFAULT_MIN_RELATIONS = 12;
/** The sliders span min–max; a typed value has no upper limit. */
export const MIN_ENTITIES_LIMIT = { min: 6, max: 40, step: 2 } as const;
export const MIN_RELATIONS_LIMIT = { min: 4, max: 60, step: 4 } as const;

const INFERRED_WEIGHT = 0.3;
/** Story-extracted extras and the crowd matter less than the actors the map found. */
const EXTRA_INFLUENCE_FACTOR = 0.6;
const CROWD_INFLUENCE = 0.15;
const CROWD_STANCE_SPREAD = 0.8;

/** What a member of the public is to the entity that drew them in. */
const CROWD_ROLE: Readonly<Record<EntityKind, { readonly noun: string; readonly tie: string }>> = {
    person: { noun: 'supporter', tie: 'follows' },
    organization: { noun: 'member', tie: 'member of' },
    place: { noun: 'resident', tie: 'lives in' },
    event: { noun: 'attendee', tie: 'attends' },
    topic: { noun: 'follower', tie: 'follows' },
    asset: { noun: 'user', tie: 'uses' },
};
/** Kinds a crowd gathers around first: places, organisations and events have members of the public. */
const CROWD_ANCHOR_KINDS: ReadonlySet<EntityKind> = new Set(['place', 'organization', 'event']);

function clampStance(value: number): number {
    return Math.max(-1, Math.min(1, value));
}

function isSameActor(a: string, b: string): boolean {
    const left = a.toLowerCase();
    const right = b.toLowerCase();
    return left.includes(right) || right.includes(left);
}

/** Further actors the story names that the map left out, ranked by how often the story mentions them. */
function storyExtras(graph: WorldGraph, seed: string, question: string, count: number): WorldGraph {
    const extracted = extractWorldGraph(seed, question);
    const ids = new Set(graph.entities.map((entity) => entity.id));
    const entities = extracted.entities
        .filter((entity) => !ids.has(entity.id) && !graph.entities.some((known) => isSameActor(known.name, entity.name)))
        .slice(0, count)
        .map((entity) => ({ ...entity, influence: entity.influence * EXTRA_INFLUENCE_FACTOR }));
    const present = new Set([...ids, ...entities.map((entity) => entity.id)]);
    const known = new Set(graph.relations.map((relation) => relationId(relation.source, relation.target)));
    const relations = extracted.relations
        .filter((relation) => present.has(relation.source) && present.has(relation.target))
        .map((relation) => ({ ...relation, id: relationId(relation.source, relation.target) }))
        .filter((relation) => !known.has(relation.id));
    return { entities, relations };
}

/** Members of the public the story implies: residents of its places, members of its organisations, each tied to where they come from. */
function crowd(graph: WorldGraph, count: number): WorldGraph {
    const byInfluence = graph.entities.toSorted((a, b) => b.influence - a.influence || a.id.localeCompare(b.id));
    const preferred = byInfluence.filter((entity) => CROWD_ANCHOR_KINDS.has(entity.kind));
    const anchors = preferred.length > 0 ? preferred : byInfluence;
    const ids = new Set(graph.entities.map((entity) => entity.id));
    const entities: ExtractedEntity[] = [];
    const relations: ExtractedRelation[] = [];
    for (let index = 0; anchors.length > 0 && entities.length < count; index++) {
        const anchor = anchors[index % anchors.length];
        const generation = Math.floor(index / anchors.length) + 1;
        const role = CROWD_ROLE[anchor.kind];
        const name = `${anchor.name} ${role.noun}${generation > 1 ? ` ${generation}` : ''}`;
        const id = `crowd-${slug(name)}`;
        if (ids.has(id)) continue;
        ids.add(id);
        const spread = (hashSeed(id) / 0xffffffff - 0.5) * CROWD_STANCE_SPREAD;
        entities.push({ id, name, kind: 'person', summary: `A member of the public drawn into the story through ${anchor.name}.`, influence: CROWD_INFLUENCE, stance: clampStance(anchor.stance * 0.5 + spread) });
        relations.push({ id: relationId(id, anchor.id), source: id, target: anchor.id, label: role.tie, weight: INFERRED_WEIGHT });
    }
    return { entities, relations };
}

function merge(graph: WorldGraph, extra: WorldGraph): WorldGraph {
    return { entities: [...graph.entities, ...extra.entities], relations: [...graph.relations, ...extra.relations] };
}

/**
 * Grows the world to at least `minimum` entities: first further actors the
 * story itself names, then members of the public it implies.
 */
export function withMinimumEntities(graph: WorldGraph, seed: string, question: string, minimum: number): WorldGraph {
    if (graph.entities.length >= minimum) return graph;
    const withStory = merge(graph, storyExtras(graph, seed, question, minimum - graph.entities.length));
    return merge(withStory, crowd(withStory, minimum - withStory.entities.length));
}

/** Partners a node weighs per new tie: enough to find a good one, few enough for a world of thousands. */
const PARTNER_SAMPLE = 24;

function inferredLabel(a: ExtractedEntity, b: ExtractedEntity, isCoMentioned: boolean): string {
    if (canSpeakKind(a.kind) && canSpeakKind(b.kind)) return a.stance * b.stance >= 0 ? 'sides with' : 'at odds with';
    return isCoMentioned ? 'mentioned with' : 'tied to';
}

interface StoryPair {
    readonly a: ExtractedEntity;
    readonly b: ExtractedEntity;
    readonly count: number;
}

/** Pairs named in one sentence of the story, most often first. */
function storyPairs(entities: readonly ExtractedEntity[], seed: string): StoryPair[] {
    const pairs = new Map<string, StoryPair>();
    for (const sentence of seed.toLowerCase().split(/(?<=[.!?])\s+/)) {
        const named = entities.filter((entity) => sentence.includes(entity.name.toLowerCase()));
        for (const [index, a] of named.entries()) {
            for (const b of named.slice(index + 1)) {
                const id = relationId(a.id, b.id);
                pairs.set(id, { a, b, count: (pairs.get(id)?.count ?? 0) + 1 });
            }
        }
    }
    return [...pairs.values()];
}

/**
 * Tops the world up to at least `minimum` ties. Pairs the story names in one
 * sentence come first; after that every pass walks the nodes from the fewest
 * ties up and gives each a tie to the least-connected of a sample of partners
 * (a fellow speaker when it speaks), so the web spreads instead of piling onto
 * hubs. Deterministic; existing ties are kept as they are.
 * ponytail: sampled partners keep it near-linear for worlds of thousands; a
 * tie is the best of PARTNER_SAMPLE candidates, not of every node.
 */
export function withMinimumRelations(graph: WorldGraph, seed: string, minimum: number): WorldGraph {
    const missing = minimum - graph.relations.length;
    if (missing <= 0) return graph;
    const { entities } = graph;
    const degree = new Map(entities.map((entity) => [entity.id, 0]));
    const bump = (id: string) => degree.set(id, (degree.get(id) ?? 0) + 1);
    for (const relation of graph.relations) {
        bump(relation.source);
        bump(relation.target);
    }
    const known = new Set(graph.relations.map((relation) => relationId(relation.source, relation.target)));
    const added: ExtractedRelation[] = [];
    const link = (a: ExtractedEntity, b: ExtractedEntity, isCoMentioned: boolean) => {
        const id = relationId(a.id, b.id);
        known.add(id);
        bump(a.id);
        bump(b.id);
        added.push({ id, source: a.id, target: b.id, label: inferredLabel(a, b, isCoMentioned), weight: INFERRED_WEIGHT });
    };
    const degreeOf = (entity: ExtractedEntity) => degree.get(entity.id) ?? 0;

    const story = storyPairs(entities, seed).filter((pair) => !known.has(relationId(pair.a.id, pair.b.id)));
    for (const pair of story.toSorted((x, y) => y.count - x.count || degreeOf(x.a) + degreeOf(x.b) - degreeOf(y.a) - degreeOf(y.b))) {
        if (added.length >= missing) break;
        link(pair.a, pair.b, true);
    }

    // A fixed shuffled order (by id hash), so a node's sampled partners are spread over the whole world.
    const shuffled = entities.toSorted((a, b) => hashSeed(a.id) - hashSeed(b.id) || a.id.localeCompare(b.id));
    const count = shuffled.length;
    let isGrowing = true;
    while (added.length < missing && isGrowing) {
        isGrowing = false;
        const byDegree = entities.toSorted((a, b) => degreeOf(a) - degreeOf(b) || b.influence - a.influence || a.id.localeCompare(b.id));
        for (const node of byDegree) {
            if (added.length >= missing) break;
            const speaks = canSpeakKind(node.kind);
            const start = hashSeed(node.id) % count;
            let best: ExtractedEntity | undefined;
            let bestScore = Infinity;
            for (let step = 0, seen = 0; step < count && seen < PARTNER_SAMPLE; step++) {
                const partner = shuffled[(start + step) % count];
                if (partner.id === node.id || known.has(relationId(node.id, partner.id))) continue;
                seen++;
                const score = degreeOf(partner) - (speaks && canSpeakKind(partner.kind) ? 1 : 0);
                if (score < bestScore) {
                    best = partner;
                    bestScore = score;
                }
            }
            if (!best) continue;
            link(node, best, false);
            isGrowing = true;
        }
    }
    return { entities, relations: [...graph.relations, ...added] };
}
