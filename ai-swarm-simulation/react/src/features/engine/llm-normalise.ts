import type { Agent, Post, Report, RoundSummary } from '@/features/model';
import { ENTITY_KINDS, MOOD_LEAN_THRESHOLD, WORLD_AUTHOR_ID, relationId, verdictDirection } from '@/features/model';
import { isRecord } from '@/features/is';
import { interleave } from './model-calls';
import { MAX_MERGED, MAX_ROUND_RELATIONS, type MergeAnswer, type RawEntity, type RoundAnswer } from './llm-schemas';
import type { ExtractedEntity, ExtractedRelation, RoundContext, RoundResult, WorldDelta, WorldGraph } from './types';
import { dedupeById } from '@/features/dedupe';

/**
 * Model output is untrusted: ids are slugged and deduplicated, half-streamed
 * entities are held back, and a forecast whose label contradicts its own text
 * is put straight.
 */

/** Ids the model may not use for entities: they belong to links and to the narrator. */
export const RESERVED_ID = /^(rel-|world$|agent-)/;

export const MIN_ENTITIES = 2;

/** The longest verdict that still reads as a label; longer answers move into the report body. */
const MAX_VERDICT_LENGTH = 32;

/** Confidence at which "Too close to call" contradicts itself. */
const CONFIDENT_CALL = 0.65;

/**
 * Models do not always follow the shape: the verdict comes back as a sentence,
 * or the body comes back empty. Keep the label short and never show a blank report.
 */
export function normaliseReport(report: Report, rounds: readonly RoundSummary[], posts: readonly Post[], agents: readonly Agent[], mood: number): Report {
    const verdict = report.verdict.trim();
    // A sentence-long verdict still says which way it goes; read that before falling back to the mood.
    const said = /^\W*(no|unlikely|not)\b/i.test(verdict) ? 'Likely no' : /^\W*(yes|likely)\b/i.test(verdict) ? 'Likely yes' : conclusionOf(verdict);
    const lean = said ?? (mood > MOOD_LEAN_THRESHOLD ? 'Leans yes' : mood < -MOOD_LEAN_THRESHOLD ? 'Leans no' : 'Too close to call');
    const isLabel = verdict.length > 0 && verdict.length <= MAX_VERDICT_LENGTH;
    const lead = isLabel ? '' : `**${verdict}**\n\n`;
    const body = report.markdown.trim();
    const fallback = [
        '**What happened.** ' + rounds.map((round) => `R${round.index}: ${round.headline}`).join(' '),
        '',
        '**In their words.**',
        ...posts.filter((post) => post.agentId !== WORLD_AUTHOR_ID).slice(-3).flatMap((post) => ['', `> \u201c${post.text}\u201d \u2014 ${agents.find((agent) => agent.id === post.agentId)?.name ?? 'an agent'}`]),
    ].join('\n');
    const confidence = Number.isFinite(report.confidence) ? Math.max(0, Math.min(1, report.confidence)) : 0.5;
    const label = isLabel ? verdict : lean;
    // Small models write a label ("Too close to call", or the opposite call) over a body that plainly
    // concludes otherwise, at high confidence: the body is what they reasoned, so it wins.
    const bodyCall = conclusionOf(body);
    const isContradiction = bodyCall !== undefined && confidence >= CONFIDENT_CALL && verdictDirection(label) !== verdictDirection(bodyCall);
    return {
        verdict: isContradiction ? bodyCall : label,
        confidence,
        markdown: `${lead}${body || fallback}`,
    };
}

/** Which way the report's opening sentence concludes, if it plainly does. */
function conclusionOf(markdown: string): 'Likely yes' | 'Likely no' | undefined {
    const lead = markdown.replace(/[*#>_]/g, '').trim().split(/(?<=[.!?])\s|\n/)[0].slice(0, 240);
    if (/\b(will not|won't|unlikely|fails?|rejected|not expected)\b/i.test(lead)) return 'Likely no';
    if (/\b(will|likely|expected to|passes|approved)\b/i.test(lead)) return 'Likely yes';
    return undefined;
}

function isEntityKind(value: unknown): value is RawEntity['kind'] {
    return ENTITY_KINDS.some((kind) => kind === value);
}

/** The entities of a partial streamed answer that are fully written (every one but the last). */
export function completeEntities(partial: unknown): RawEntity[] {
    if (!isRecord(partial) || !Array.isArray(partial.entities)) return [];
    return partial.entities.slice(0, -1).flatMap((entry: unknown) => {
        if (!isRecord(entry)) return [];
        const { id, name, kind, summary, influence, stance } = entry;
        if (typeof id !== 'string' || typeof name !== 'string' || !isEntityKind(kind)) return [];
        return [{
            id,
            name,
            kind,
            summary: typeof summary === 'string' ? summary : '',
            influence: typeof influence === 'number' ? influence : 0.5,
            stance: typeof stance === 'number' ? stance : 0,
        }];
    });
}

/**
 * The model's ids are untrusted: slugify, drop reserved and duplicate ones, and
 * keep a table from every id and name the model used to the slug, so relation
 * endpoints can be remapped (models invent ids like PERSON_001).
 */
export function normaliseEntities(raw: readonly RawEntity[]): { readonly entities: ExtractedEntity[]; readonly slugOf: ReadonlyMap<string, string> } {
    const slugOf = new Map<string, string>();
    const used = new Set<string>();
    const entities = raw.flatMap((entity) => {
        const id = slugify(entity.id) || slugify(entity.name);
        if (!id || RESERVED_ID.test(id) || slugOf.has(entity.id) || used.has(id) || !entity.name.trim()) return [];
        slugOf.set(entity.id, id);
        slugOf.set(entity.name, id);
        used.add(id);
        return [{ ...entity, id }];
    });
    return { entities, slugOf };
}

/** A kebab-case id from any name or id a model wrote. */
export function slugify(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

/** A relation as a model wrote it: endpoints are whatever ids or names it used. */
interface RawRelation {
    readonly source: string;
    readonly target: string;
    readonly label: string;
    readonly weight: number;
}

/** A relation with both endpoints mapped onto known entity ids, or null when either is unknown (or they are the same). */
export function resolveRelation(relation: RawRelation, slugOf: ReadonlyMap<string, string>): ExtractedRelation | null {
    const source = slugOf.get(relation.source) ?? slugOf.get(slugify(relation.source));
    const target = slugOf.get(relation.target) ?? slugOf.get(slugify(relation.target));
    if (!source || !target || source === target) return null;
    return { ...relation, source, target, id: relationId(source, target) };
}

/**
 * One round from its batches' answers: injected events first, then the
 * batches' posts interleaved (only real authors, replies only to feed posts),
 * every stance, at most `MAX_ROUND_RELATIONS` new ties between known entities,
 * a mood weighted by batch size and the most heated batch's headline.
 */
export function assembleRound(answers: readonly RoundAnswer[], context: RoundContext, feed: readonly Post[]): RoundResult {
    const { agents, round, injectedEvents, graph } = context;
    const createdAt = Date.now();
    const eventPosts: Post[] = injectedEvents.map((headline, index) => ({ id: `post-${round}-event-${index}`, round, agentId: WORLD_AUTHOR_ID, text: headline, sentiment: 0, createdAt: createdAt + index }));
    const agentIds = new Set(agents.map((agent) => agent.id));
    const newPosts: Post[] = interleave(answers.map((answer) => answer.posts))
        .filter((post) => agentIds.has(post.agentId))
        .map((post, index) => ({
            id: `post-${round}-${post.agentId}-${index}`,
            round,
            agentId: post.agentId,
            text: post.text,
            replyTo: post.replyTo && feed.some((candidate) => candidate.id === post.replyTo) ? post.replyTo : undefined,
            sentiment: post.sentiment,
            createdAt: createdAt + eventPosts.length + index,
        }));
    const stances: Record<string, number> = {};
    for (const answer of answers) {
        for (const entry of answer.stances) if (agentIds.has(entry.agentId)) stances[entry.agentId] = entry.stance;
    }
    const entityIds = new Set(graph.entities.map((entity) => entity.id));
    const newRelations = dedupeById(answers.flatMap((answer) => answer.newRelations)
        .filter((relation) => entityIds.has(relation.source) && entityIds.has(relation.target) && relation.source !== relation.target)
        .map((relation) => ({ ...relation, id: relationId(relation.source, relation.target) })))
        .slice(0, MAX_ROUND_RELATIONS);
    const sizeOf = (answer: RoundAnswer) => Math.max(1, answer.posts.length);
    const totalSize = answers.reduce((sum, answer) => sum + sizeOf(answer), 0);
    const mood = totalSize === 0 ? 0 : answers.reduce((sum, answer) => sum + answer.mood * sizeOf(answer), 0) / totalSize;
    const loudest = answers.reduce<RoundAnswer | undefined>((best, answer) => (!best || Math.abs(answer.mood) > Math.abs(best.mood) ? answer : best), undefined);
    return { posts: [...eventPosts, ...newPosts], newRelations, stances, summary: { index: round, headline: loudest?.headline ?? 'Nobody spoke this round.', mood }};
}

/**
 * What new information changes in a world: entities the text names under an
 * existing id (or alias) are updated, the rest are born; ties need known ends
 * and must be new. At most `MAX_MERGED` of each.
 */
export function mergeToDelta(answer: MergeAnswer, graph: WorldGraph): WorldDelta {
    const existingIds = new Set(graph.entities.map((entity) => entity.id));
    const known = new Set(graph.relations.map((relation) => relationId(relation.source, relation.target)));
    const slugOf = new Map<string, string>();
    for (const entity of graph.entities) {
        slugOf.set(entity.id, entity.id);
        slugOf.set(entity.name, entity.id);
    }
    const newEntities: ExtractedEntity[] = [];
    const updatedEntities: ExtractedEntity[] = [];
    for (const entity of answer.entities.slice(0, MAX_MERGED)) {
        const id = existingIds.has(entity.id) ? entity.id : slugify(entity.id) || slugify(entity.name);
        if (!id || RESERVED_ID.test(id) || slugOf.has(entity.id) && slugOf.get(entity.id) !== id) continue;
        const existing = graph.entities.find((candidate) => candidate.id === id);
        if (existing) {
            if (!updatedEntities.some((candidate) => candidate.id === id)) updatedEntities.push({ ...existing, summary: entity.summary, stance: entity.stance });
        } else if (!newEntities.some((candidate) => candidate.id === id)) {
            newEntities.push({ ...entity, id });
        }
        slugOf.set(entity.id, id);
        slugOf.set(entity.name, id);
    }
    const newRelations: ExtractedRelation[] = [];
    for (const relation of answer.relations.slice(0, MAX_MERGED)) {
        const resolved = resolveRelation(relation, slugOf);
        if (!resolved || known.has(resolved.id)) continue;
        known.add(resolved.id);
        newRelations.push(resolved);
    }
    return { newEntities, updatedEntities, newRelations, headline: answer.headline };
}
