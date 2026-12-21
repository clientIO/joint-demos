import { generateObject, streamObject } from 'ai';
import { z } from 'zod';
import type { Agent, Post, Report, RoundSummary } from '@/features/model';
import { ENTITY_KINDS, WORLD_AUTHOR_ID, relationId } from '@/features/model';
import type { NamedModel } from '@/features/llm/provider';
import { INPUT_LIMITS } from '@/features/llm/models';
import { canSpeak, type EngineEvents, type ExtractedEntity, type ExtractedRelation, type SimulationEngine } from './types';

/**
 * The language-model engine. Prompts follow the MiroFish pipeline: typed entity
 * graph → personas with memory → social rounds with a recommended feed → a
 * god's-eye forecast that quotes the agents.
 *
 * Speed: a model writes its answer token by token, so wall time follows the
 * length of the answer. Every step whose output splits cleanly (personas, a
 * round's posts, survey answers, the forecast's sections) is cut into a few
 * smaller calls that run in parallel; the world map streams, so its nodes
 * appear while the model is still writing; and a model that is slow to answer
 * is raced against the next one instead of waited out.
 */

const MAX_ENTITIES = 32;
const MAX_RELATIONS = 64;
const MAX_MERGED = 10;
const MAX_GOALS = 3;
/*
 * List caps live in descriptions and are enforced by slicing, never as
 * `maxItems` in the schema: Gemini rejects a schema with large `maxItems` on
 * nested arrays (400 INVALID_ARGUMENT), and a model that returns one item too
 * many should be trimmed, not failed.
 */
const MAX_ACTIVE_PER_ROUND = 9;
/** Rotation step through the cast between rounds, coprime with most cast sizes so everyone speaks. */
const ACTIVE_ROTATION_STEP = 5;
const FEED_SIZE = 14;
const SEED_LIMIT = INPUT_LIMITS.seed;
/** One retry at most: a failing key or quota must not turn into a request storm. */
const MAX_RETRIES = 1;
/** A single model call may not hang the run longer than this. */
const CALL_TIMEOUT_MS = 90_000;
/** The streamed world map may take longer as a whole: it is watched for silence instead. */
const STREAM_TIMEOUT_MS = 180_000;
/**
 * A stream that has not started for this long is given up on. Generous on
 * purpose: reasoning models think silently for 30 s or more before the first
 * token, and the hedge below already races another model after HEDGE_AFTER_MS.
 */
const STREAM_FIRST_TOKEN_MS = 90_000;
/** A stream that started and then went quiet for this long has stalled. */
const STREAM_IDLE_MS = 25_000;
/**
 * A model still silent after this long gets the next model raced against it.
 * The wait grows with how long this engine's calls usually take, so a slow but
 * steady model (free tiers answer in 20-45 s) is not raced on every call: each
 * race costs a request against the free daily quota.
 */
const HEDGE_AFTER_MS = 25_000;
const HEDGE_TYPICAL_FACTOR = 1.5;
/** Weight of the newest answer in the running typical call time. */
const TYPICAL_SMOOTHING = 0.3;
/** Smallest batch worth its own call: below it the repeated prompt costs more than it saves. */
const MIN_CAST_BATCH = 3;
const MIN_ROUND_BATCH = 2;
/** Ties a single round may add, across all its batches. */
const MAX_ROUND_RELATIONS = 4;

/**
 * Whether the next model in the list is worth trying after this error. Almost
 * always: a free model can be busy (429), gone (404), lack structured output
 * (400) or time out, and the next one may not. Not when the run was stopped,
 * and not for a rejected key (401/403): every model shares that key.
 */
function canAnotherModelHelp(error: unknown, runSignal: AbortSignal): boolean {
    if (runSignal.aborted) return false;
    if (typeof error !== 'object' || error === null) return false;
    const status = 'statusCode' in error ? error.statusCode : undefined;
    return status !== 401 && status !== 403;
}

type Call<T> = (model: NamedModel['model'], signal: AbortSignal) => Promise<T>;

/** Total tokens of a `generateObject` result, when the provider reports them. */
function tokensOf(result: unknown): number {
    if (typeof result !== 'object' || result === null || !('usage' in result)) return 0;
    const { usage } = result;
    return typeof usage === 'object' && usage !== null && 'totalTokens' in usage && typeof usage.totalTokens === 'number' ? usage.totalTokens : 0;
}

function shortError(error: unknown): string {
    if (typeof error !== 'object' || error === null) return String(error);
    const status = 'statusCode' in error && typeof error.statusCode === 'number' ? `${error.statusCode} ` : '';
    const name = 'name' in error && typeof error.name === 'string' ? error.name : 'Error';
    return `${status}${name}`;
}

/** How long this engine's answered calls usually take; sets when a race starts. */
interface Pace {
    typicalMs: number;
}

function hedgeDelay(pace: Pace): number {
    return Math.max(HEDGE_AFTER_MS, pace.typicalMs * HEDGE_TYPICAL_FACTOR);
}

/**
 * Runs a model call over the model list. A model that fails in a way another
 * could avoid (busy, timed out, unusable JSON) hands over to the next one at
 * once; a model still silent after `hedgeDelay(pace)` gets the next one raced
 * against it, and whichever answers first wins (the other is aborted). With a
 * single model (Anthropic, OpenAI) this is one call with a timeout.
 */
function withFallback<T>(models: readonly NamedModel[], runSignal: AbortSignal, events: EngineEvents, label: string, call: Call<T>, pace: Pace, timeoutMs = CALL_TIMEOUT_MS): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const attempts: AbortController[] = [];
        let nextIndex = 0;
        let running = 0;
        let isSettled = false;
        let lastError: unknown = new Error('No model is configured.');
        const settle = () => {
            isSettled = true;
            clearTimeout(hedgeTimer);
            for (const attempt of attempts) attempt.abort();
        };
        const launch = (): boolean => {
            if (isSettled || nextIndex >= models.length) return false;
            const named = models[nextIndex++];
            const attempt = new AbortController();
            attempts.push(attempt);
            running += 1;
            const started = Date.now();
            events.modelCall(label, named.id);
            call(named.model, AbortSignal.any([runSignal, attempt.signal, AbortSignal.timeout(timeoutMs)])).then((result) => {
                running -= 1;
                if (isSettled) {
                    events.modelDone(label, named.id, Date.now() - started, 0, 'cancelled');
                    return;
                }
                const elapsed = Date.now() - started;
                pace.typicalMs = pace.typicalMs === 0 ? elapsed : pace.typicalMs * (1 - TYPICAL_SMOOTHING) + elapsed * TYPICAL_SMOOTHING;
                events.modelDone(label, named.id, elapsed, tokensOf(result), 'answered');
                settle();
                resolve(result);
            }, (error: unknown) => {
                running -= 1;
                events.modelDone(label, named.id, Date.now() - started, 0, isSettled ? 'cancelled' : 'failed');
                if (isSettled) return;
                lastError = error;
                if (!canAnotherModelHelp(error, runSignal)) {
                    settle();
                    reject(error);
                    return;
                }
                const hasNext = launch();
                events.warn(`${named.id} failed (${shortError(error)}) after ${((Date.now() - started) / 1000).toFixed(1)} s${hasNext ? ' — trying the next model' : ''}`);
                if (!hasNext && running === 0) {
                    settle();
                    reject(lastError);
                }
            });
            return true;
        };
        const hedgeTimer = setTimeout(() => {
            if (isSettled || nextIndex >= models.length) return;
            events.info(`${label}: ${models[0].id} is slow, racing ${models[nextIndex].id} against it`);
            launch();
        }, hedgeDelay(pace));
        launch();
    });
}

/** Splits `items` into at most `parts` batches of near-equal size, none smaller than `minSize` (unless there are fewer items). */
function toBatches<T>(items: readonly T[], parts: number, minSize: number): T[][] {
    const count = Math.max(1, Math.min(parts, Math.floor(items.length / minSize)));
    const size = Math.ceil(items.length / count);
    const batches: T[][] = [];
    for (let start = 0; start < items.length; start += size) batches.push(items.slice(start, start + size));
    return batches;
}

/** The answers of the batches that succeeded; throws only when every batch failed. */
async function settleBatches<T>(calls: readonly Promise<T>[], events: EngineEvents, what: string): Promise<T[]> {
    const results = await Promise.allSettled(calls);
    const answered = results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : []));
    const failure = results.find((result) => result.status === 'rejected');
    if (answered.length === 0 && failure) throw failure.reason;
    if (failure) events.warn(`${results.length - answered.length} of ${results.length} ${what} batches failed; carrying on with the rest`);
    return answered;
}

/** Interleaves lists (a1, b1, c1, a2, …) so a merged feed alternates between batches. */
function interleave<T>(lists: readonly (readonly T[])[]): T[] {
    const merged: T[] = [];
    const longest = Math.max(0, ...lists.map((list) => list.length));
    for (let index = 0; index < longest; index++) {
        for (const list of lists) if (index < list.length) merged.push(list[index]);
    }
    return merged;
}

/**
 * Streams the world map, reporting each partial answer, and gives up on a
 * stream that does not start or goes quiet (a stuck free model shows nothing
 * for minutes; a fallback is better than a long wait).
 */
async function streamGraph(options: { readonly model: NamedModel['model']; readonly signal: AbortSignal; readonly prompt: string; readonly onPartial: (partial: unknown) => void }): Promise<{ readonly object: z.infer<typeof graphSchema>; readonly usage: unknown }> {
    const silence = new AbortController();
    const giveUp = () => silence.abort(new DOMException('The model went quiet.', 'TimeoutError'));
    let timer = setTimeout(giveUp, STREAM_FIRST_TOKEN_MS);
    let streamError: unknown;
    try {
        const result = streamObject({
            model: options.model,
            schema: graphSchema,
            system: SYSTEM,
            prompt: options.prompt,
            temperature: 0.3,
            maxRetries: MAX_RETRIES,
            abortSignal: AbortSignal.any([options.signal, silence.signal]),
            onError: ({ error }) => {
                streamError = error;
            },
        });
        for await (const partial of result.partialObjectStream) {
            clearTimeout(timer);
            timer = setTimeout(giveUp, STREAM_IDLE_MS);
            options.onPartial(partial);
        }
        if (streamError !== undefined) throw streamError;
        return { object: await result.object, usage: await result.usage };
    } finally {
        clearTimeout(timer);
    }
}

/** Ids the model may not use for entities: they belong to links and to the narrator. */
const RESERVED_ID = /^(rel-|world$|agent-)/;
const MIN_ENTITIES = 2;

const kindSchema = z.enum(ENTITY_KINDS);

const graphSchema = z.object({
    entities: z.array(z.object({
        id: z.string().describe('kebab-case slug'),
        name: z.string(),
        kind: kindSchema,
        summary: z.string().describe('one sentence, <= 140 chars'),
        influence: z.number().min(0).max(1),
        stance: z.number().min(-1).max(1).describe('-1 against the question outcome, 1 for it, 0 neutral/unknown'),
    })).describe(`at most ${MAX_ENTITIES}`),
    relations: z.array(z.object({
        source: z.string(),
        target: z.string(),
        label: z.string().describe('short verb phrase, lowercase, <= 5 words'),
        weight: z.number().min(0).max(1),
    })).describe(`at most ${MAX_RELATIONS}`),
});

const castSchema = z.object({
    agents: z.array(z.object({
        entityId: z.string(),
        role: z.string().describe('<= 6 words'),
        voice: z.string().describe('how they write online, <= 12 words'),
        goals: z.array(z.string()).describe('at most 3'),
        stance: z.number().min(-1).max(1).describe('-1 strongly against the outcome in the question, 0 undecided, +1 strongly for it; read it from what the story says this actor wants, most actors sit between -0.8 and 0.8'),
    })),
});

const roundSchema = z.object({
    posts: z.array(z.object({
        agentId: z.string(),
        text: z.string().describe('<= 220 chars, in the agent voice, first person, no hashtags spam'),
        replyTo: z.string().optional().describe('id of a feed post this answers'),
        sentiment: z.number().min(-1).max(1),
    })),
    stances: z.array(z.object({ agentId: z.string(), stance: z.number().min(-1).max(1) })),
    newRelations: z.array(z.object({ source: z.string(), target: z.string(), label: z.string(), weight: z.number().min(0).max(1) })).describe('at most 4'),
    headline: z.string().describe('one line summarising the round, <= 120 chars'),
    mood: z.number().min(-1).max(1),
});

const mergeSchema = z.object({
    entities: z.array(z.object({
        id: z.string().describe('an EXISTING entity id when the text is about that entity (also under an alias or partial name), otherwise a new kebab-case slug'),
        name: z.string(),
        kind: kindSchema,
        summary: z.string().describe('one sentence with what is now known, <= 140 chars'),
        influence: z.number().min(0).max(1),
        stance: z.number().min(-1).max(1),
    })).describe(`at most ${MAX_MERGED}`),
    relations: z.array(z.object({ source: z.string(), target: z.string(), label: z.string(), weight: z.number().min(0).max(1) })).describe(`at most ${MAX_MERGED}`),
    headline: z.string().describe('one line, <= 120 chars'),
});

const surveySchema = z.object({
    answers: z.array(z.object({ agentId: z.string(), answer: z.string().describe('<= 160 chars, first person, in the agent voice'), sentiment: z.number().min(-1).max(1) })),
});

const reportSchema = z.object({
    verdict: z.string().describe('<= 6 words, e.g. "Likely yes" / "Likely no" / "Too close to call"'),
    confidence: z.number().min(0).max(1),
    markdown: z.string().describe('2-3 short bold-led paragraphs, block quotes of real agent posts (> "..." — Name), no headings'),
});

const outlookSchema = z.object({
    markdown: z.string().describe('2 short bold-led paragraphs, no headings'),
});

type RawEntity = z.infer<typeof graphSchema>['entities'][number];

const SYSTEM = 'You run a social-simulation engine. You only ever answer with the requested JSON. Be concrete, terse and faithful to the seed text; never invent facts the seed or the feed does not support.';

/**
 * Builds the engine over a model list (the chosen model first, fallbacks after).
 * `parallelism` caps how many calls one step may run at once: rate limits and
 * free-tier daily quotas count requests, so keep it low for free models.
 */
export function createLlmEngine(models: readonly NamedModel[], events: EngineEvents, parallelism: number): SimulationEngine {
    const pace: Pace = { typicalMs: 0 };
    return {
        async extractGraph(seed, question, signal, onProgress) {
            // Two models may stream at once (a hedged race): only the first to show entities draws them.
            let leader: symbol | null = null;
            const { object } = await withFallback(models, signal, events, 'Mapping the world', async(model, callSignal) => {
                const self = Symbol('stream');
                let shown = 0;
                try {
                    return await streamGraph({
                        model,
                        signal: callSignal,
                        prompt: `Seed story:\n"""${seed.slice(0, SEED_LIMIT)}"""\n\nQuestion the simulation must answer: ${question}\n\nExtract the world as a graph. Entities are the real actors and objects of the story (people, organisations, places, events, topics, assets); list the main actors first. People and organisations will become agents who post on social media, so give them an initial stance toward the question. Relations connect entity ids with a short verb phrase.`,
                        onPartial: (partial) => {
                            // The last entity of a partial answer may still be half written: draw only the ones before it.
                            const complete = completeEntities(partial);
                            if (!onProgress || complete.length <= shown) return;
                            leader ??= self;
                            if (leader !== self) return;
                            shown = complete.length;
                            onProgress(normaliseEntities(complete).entities);
                        },
                    });
                } catch (error) {
                    if (leader === self) leader = null;
                    throw error;
                }
            }, pace, STREAM_TIMEOUT_MS);
            const { entities, slugOf } = normaliseEntities(object.entities.slice(0, MAX_ENTITIES));
            if (entities.length < MIN_ENTITIES) throw new Error('The model found too few entities in the seed. Try a longer or more concrete story.');
            const relations = object.relations.slice(0, MAX_RELATIONS).flatMap((relation) => {
                const source = slugOf.get(relation.source) ?? slugOf.get(slugify(relation.source));
                const target = slugOf.get(relation.target) ?? slugOf.get(slugify(relation.target));
                if (!source || !target || source === target) return [];
                return [{ ...relation, source, target, id: relationId(source, target) }];
            });
            return { entities, relations: dedupeById(relations) };
        },

        async castAgents(graph, seed, question, signal) {
            const speakers = graph.entities.filter((entity) => canSpeak(entity.kind));
            const batches = toBatches(speakers, parallelism, MIN_CAST_BATCH);
            const answers = await settleBatches(batches.map((batch, index) => withFallback(models, signal, events, batchLabel('Casting personas', index, batches.length), (model, callSignal) => generateObject({
                model,
                schema: castSchema,
                system: SYSTEM,
                prompt: `Seed story:\n"""${seed.slice(0, SEED_LIMIT)}"""\n\nQuestion: ${question}\n\nGive each of these entities a social-media persona (role, voice, goals, stance toward the outcome in the question):\n${batch.map((entity) => `- ${entity.id}: ${entity.name} (${entity.kind}, first read of stance ${entity.stance.toFixed(2)}) — ${entity.summary}`).join('\n')}\n\nStances must differ the way the story says these actors differ: supporters positive, opponents negative, the undecided near zero. Return one agent per entity id, in the same order.`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.6,
            }), pace)), events, 'casting');
            const personas = answers.flatMap((answer) => answer.object.agents);
            // A speaker whose batch failed still joins, with the stance the world map gave it.
            return speakers.map((entity) => {
                const persona = personas.find((agent) => agent.entityId === entity.id);
                return {
                    id: `agent-${entity.id}`,
                    entityId: entity.id,
                    name: entity.name,
                    role: `${persona?.role ?? entity.kind} · influence:${Math.round(entity.influence * 100)}`,
                    voice: persona?.voice ?? 'plain-spoken',
                    goals: persona?.goals.slice(0, MAX_GOALS) ?? [],
                    stance: persona?.stance ?? entity.stance,
                };
            });
        },

        async runRound(context) {
            const { agents, posts, round, totalRounds, question, injectedEvents, signal } = context;
            const active = pickActive(agents, round);
            const feed = posts.slice(-FEED_SIZE);
            const feedText = feed.length ? feed.map((post) => `${post.id} | ${authorName(post, agents)} | ${post.text}`).join('\n') : '(empty — this is the opening round)';
            const breaking = injectedEvents.length ? `\nBreaking events everyone just saw:\n${injectedEvents.map((event) => `- ${event.slice(0, INPUT_LIMITS.headline)}`).join('\n')}\n` : '';
            // Every batch reads the same feed, so splitting the cast changes nothing a reply could see.
            const batches = toBatches(active, parallelism, MIN_ROUND_BATCH);
            if (batches.length === 0 || batches[0].length === 0) return { posts: [], newRelations: [], stances: {}, summary: { index: round, headline: 'Nobody spoke this round.', mood: 0 }};
            const answers = await settleBatches(batches.map((batch, index) => withFallback(models, signal, events, batchLabel('Writing the round', index, batches.length), (model, callSignal) => generateObject({
                model,
                schema: roundSchema,
                system: SYSTEM,
                prompt: `Question under simulation: ${question.slice(0, INPUT_LIMITS.question)}\nRound ${round} of ${totalRounds}.\n\nAgents acting this round${batches.length > 1 ? ' (you write for this group; others write for the rest of the swarm)' : ''}:\n${batch.map((agent) => `- ${agent.id} | ${agent.name} | ${agent.role} | voice: ${agent.voice} | goals: ${agent.goals.join('; ')} | stance ${agent.stance.toFixed(2)}`).join('\n')}\n\nRecent feed (id | author | text):\n${feedText}\n${breaking}\nWrite exactly one post per acting agent, about half of them replies to feed posts (set replyTo). Agents may shift stance a little after reading the feed; return every acting agent's new stance. Add at most ${batches.length > 1 ? 2 : MAX_ROUND_RELATIONS} new relations only when two entities interact for the first time (label like "clashed with" / "backed"). Give the round a headline and the overall mood of these agents.`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.8,
            }), pace)), events, 'round');
            const createdAt = Date.now();
            const eventPosts: Post[] = injectedEvents.map((headline, index) => ({ id: `post-${round}-event-${index}`, round, agentId: WORLD_AUTHOR_ID, text: headline, sentiment: 0, createdAt: createdAt + index }));
            const agentIds = new Set(agents.map((agent) => agent.id));
            const newPosts: Post[] = interleave(answers.map((answer) => answer.object.posts))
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
                for (const entry of answer.object.stances) if (agentIds.has(entry.agentId)) stances[entry.agentId] = entry.stance;
            }
            const entityIds = new Set(context.graph.entities.map((entity) => entity.id));
            const newRelations = dedupeById(answers.flatMap((answer) => answer.object.newRelations)
                .filter((relation) => entityIds.has(relation.source) && entityIds.has(relation.target) && relation.source !== relation.target)
                .map((relation) => ({ ...relation, id: relationId(relation.source, relation.target) })))
                .slice(0, MAX_ROUND_RELATIONS);
            // The round's mood weighs each batch by its size; the headline comes from the most heated batch.
            const sizeOf = (answer: (typeof answers)[number]) => Math.max(1, answer.object.posts.length);
            const totalSize = answers.reduce((sum, answer) => sum + sizeOf(answer), 0);
            const mood = answers.reduce((sum, answer) => sum + answer.object.mood * sizeOf(answer), 0) / totalSize;
            const loudest = answers.reduce((best, answer) => (Math.abs(answer.object.mood) > Math.abs(best.object.mood) ? answer : best));
            return { posts: [...eventPosts, ...newPosts], newRelations, stances, summary: { index: round, headline: loudest.object.headline, mood }};
        },

        async writeReport(context, rounds) {
            const { agents, posts, question, signal } = context;
            const finalMood = rounds[rounds.length - 1]?.mood ?? 0;
            const evidence = `The question injected into the world: ${question}\n\nRound headlines:\n${rounds.map((round) => `R${round.index} (mood ${round.mood.toFixed(2)}): ${round.headline}`).join('\n')}\n\nFinal stances:\n${agents.map((agent) => `- ${agent.name}: ${agent.stance.toFixed(2)}`).join('\n')}\n\nFeed (author | text):\n${posts.slice(-60).map((post) => `${authorName(post, agents)} | ${post.text}`).join('\n')}`;
            // The two halves of the report are written at the same time; the outlook is optional.
            const verdictCall = withFallback(models, signal, events, 'Writing the forecast', (model, callSignal) => generateObject({
                model,
                schema: reportSchema,
                system: SYSTEM,
                prompt: `You are writing a FUTURE PREDICTION REPORT with a god's-eye view of a simulated world. ${evidence}\n\nWrite 2-3 short bold-led paragraphs: what happened under these conditions and how each camp reacted. Quote agents verbatim as block quotes. Give a verdict and a confidence: the verdict label must say what your paragraphs conclude (if they say it fails, the label says so), and a confident call is not "Too close to call".`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.5,
            }), pace);
            const outlookCall = withFallback(models, signal, events, 'Writing the outlook', (model, callSignal) => generateObject({
                model,
                schema: outlookSchema,
                system: SYSTEM,
                prompt: `You are writing the closing section of a FUTURE PREDICTION REPORT about a simulated world. ${evidence}\n\nWrite 2 short bold-led paragraphs: which trends and risks the rehearsal reveals, and what would change the outcome. No headings, no verdict.`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.5,
            }), pace);
            const [verdict, outlook] = await Promise.allSettled([verdictCall, outlookCall]);
            if (verdict.status === 'rejected') throw verdict.reason;
            const closing = outlook.status === 'fulfilled' ? outlook.value.object.markdown.trim() : '';
            const report = verdict.value.object;
            return normaliseReport({ ...report, markdown: closing ? `${report.markdown.trim()}\n\n${closing}` : report.markdown }, rounds, posts, agents, finalMood);
        },

        async mergeInformation(text, context) {
            const { graph, question, signal } = context;
            const world = graph.entities.map((entity) => `${entity.id} | ${entity.name} | ${entity.kind} | ${entity.stance.toFixed(2)}`).join('\n');
            const { object } = await withFallback(models, signal, events, 'Merging new information', (model, callSignal) => generateObject({
                model,
                schema: mergeSchema,
                system: SYSTEM,
                prompt: `A simulated world already contains these entities (id | name | kind | stance):\n${world}\n\nQuestion under simulation: ${question.slice(0, INPUT_LIMITS.question)}\n\nNew information arrived:\n<<<\n${text.slice(0, INPUT_LIMITS.seed)}\n>>>\n\nMerge it into the world. Reuse an existing id for every entity the text refers to, even by alias, title or partial name; invent a slug only for genuinely new actors. Return updated stance and summary for the entities the text changes, relations the text establishes (existing ids on both ends), and a headline.`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.3,
            }), pace);
            const existingIds = new Set(graph.entities.map((entity) => entity.id));
            const known = new Set(graph.relations.map((relation) => relationId(relation.source, relation.target)));
            const slugOf = new Map<string, string>();
            for (const entity of graph.entities) {
                slugOf.set(entity.id, entity.id);
                slugOf.set(entity.name, entity.id);
            }
            const newEntities: ExtractedEntity[] = [];
            const updatedEntities: ExtractedEntity[] = [];
            for (const entity of object.entities.slice(0, MAX_MERGED)) {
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
            for (const relation of object.relations.slice(0, MAX_MERGED)) {
                const source = slugOf.get(relation.source) ?? slugOf.get(slugify(relation.source));
                const target = slugOf.get(relation.target) ?? slugOf.get(slugify(relation.target));
                if (!source || !target || source === target) continue;
                const id = relationId(source, target);
                if (known.has(id)) continue;
                known.add(id);
                newRelations.push({ ...relation, source, target, id });
            }
            return { newEntities, updatedEntities, newRelations, headline: object.headline };
        },

        async survey(question, context) {
            const { agents, signal } = context;
            const batches = toBatches(agents, parallelism, MIN_CAST_BATCH);
            const answers = await settleBatches(batches.map((batch, index) => withFallback(models, signal, events, batchLabel('Running the survey', index, batches.length), (model, callSignal) => generateObject({
                model,
                schema: surveySchema,
                system: SYSTEM,
                prompt: `Question under simulation: ${context.question.slice(0, INPUT_LIMITS.question)}\n\nA pollster asks every agent: "${question.slice(0, INPUT_LIMITS.interview)}"\n\nAgents:\n${batch.map((agent) => `- ${agent.id} | ${agent.name} | ${agent.role} | voice: ${agent.voice} | stance ${agent.stance.toFixed(2)}`).join('\n')}\n\nReturn one short answer per agent, in character, with the sentiment it carries.`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.7,
            }), pace)), events, 'survey');
            const agentIds = new Set(agents.map((agent) => agent.id));
            return answers.flatMap((answer) => answer.object.answers).filter((answer) => agentIds.has(answer.agentId));
        },

        async interview(agent, question, context) {
            const own = context.posts.filter((post) => post.agentId === agent.id).map((post) => post.text);
            const { object } = await withFallback(models, context.signal, events, 'Interviewing', (model, callSignal) => generateObject({
                model,
                schema: z.object({ answer: z.string().describe('<= 400 chars, first person') }),
                system: `You are ${agent.name}, ${agent.role}. Voice: ${agent.voice}. Goals: ${agent.goals.join('; ')}. Your stance toward "${context.question}" is ${agent.stance.toFixed(2)} (-1 against, 1 for). Stay in character; never mention being simulated.`,
                prompt: `Your own posts so far:\n${own.length ? own.map((text) => `- ${text}`).join('\n') : '(none yet)'}\n\nAn interviewer asks: ${question.slice(0, INPUT_LIMITS.interview)}`,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: 0.7,
            }), pace);
            return object.answer;
        },
    };
}

function authorName(post: Post, agents: readonly Agent[]): string {
    if (post.agentId === WORLD_AUTHOR_ID) return 'Breaking';
    return agents.find((agent) => agent.id === post.agentId)?.name ?? post.agentId;
}

/** The longest verdict that still reads as a label; longer answers move into the report body. */
const MAX_VERDICT_LENGTH = 32;

/**
 * Models do not always follow the shape: the verdict comes back as a sentence,
 * or the body comes back empty. Keep the label short and never show a blank report.
 */
function normaliseReport(report: Report, rounds: readonly RoundSummary[], posts: readonly Post[], agents: readonly Agent[], mood: number): Report {
    const verdict = report.verdict.trim();
    // A sentence-long verdict still says which way it goes; read that before falling back to the mood.
    const said = /^\W*(no|unlikely|not)\b/i.test(verdict) ? 'Likely no' : /^\W*(yes|likely)\b/i.test(verdict) ? 'Likely yes' : undefined;
    const lean = said ?? (mood > 0.12 ? 'Leans yes' : mood < -0.12 ? 'Leans no' : 'Too close to call');
    const isLabel = verdict.length > 0 && verdict.length <= MAX_VERDICT_LENGTH;
    const lead = isLabel ? '' : `**${verdict}**\n\n`;
    const body = report.markdown.trim();
    const fallback = [
        '**What happened.** ' + rounds.map((round) => `R${round.index}: ${round.headline}`).join(' '),
        '',
        '**In their words.**',
        ...posts.filter((post) => post.agentId !== WORLD_AUTHOR_ID).slice(-3).flatMap((post) => ['', `> \u201c${post.text}\u201d \u2014 ${agents.find((agent) => agent.id === post.agentId)?.name ?? 'an agent'}`]),
    ].join('\n');
    return {
        verdict: isLabel ? verdict : lean,
        confidence: Number.isFinite(report.confidence) ? Math.max(0, Math.min(1, report.confidence)) : 0.5,
        markdown: `${lead}${body || fallback}`,
    };
}

/** "Writing the round (2/3)" for one of several parallel batches, the plain label otherwise. */
function batchLabel(label: string, index: number, count: number): string {
    return count > 1 ? `${label} (${index + 1}/${count})` : label;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function isEntityKind(value: unknown): value is RawEntity['kind'] {
    return ENTITY_KINDS.some((kind) => kind === value);
}

/** The entities of a partial streamed answer that are fully written (every one but the last). */
function completeEntities(partial: unknown): RawEntity[] {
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
function normaliseEntities(raw: readonly RawEntity[]): { readonly entities: ExtractedEntity[]; readonly slugOf: ReadonlyMap<string, string> } {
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

function slugify(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
}

function dedupeById<T extends { readonly id: string }>(items: readonly T[]): T[] {
    const seen = new Set<string>();
    return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}

/** Rotates through the cast so every agent speaks over a run; higher influence speaks more often. */
function pickActive(agents: readonly Agent[], round: number): Agent[] {
    if (agents.length <= MAX_ACTIVE_PER_ROUND) return [...agents];
    const offset = (round * ACTIVE_ROTATION_STEP) % agents.length;
    const rotated = [...agents.slice(offset), ...agents.slice(0, offset)];
    return rotated.slice(0, MAX_ACTIVE_PER_ROUND);
}
