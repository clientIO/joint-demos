import { generateObject, generateText, stepCountIs, streamObject } from 'ai';
import { z } from 'zod';
import { dedupeById } from '@/features/dedupe';
import type { Agent } from '@/features/model';
import { canSpeakKind } from '@/features/model';
import type { NamedModel } from '@/features/llm/provider';
import type { ToolKit } from '@/features/tools/swarm-tools';
import { DEFAULT_MIN_ENTITIES, DEFAULT_MIN_RELATIONS } from './connections';
import { castPrompt, forecastEvidence, interviewPrompt, interviewSystem, mapPrompt, mergePrompt, outlookPrompt, roundPrompt, surveyPrompt, verdictPrompt } from './llm-prompts';
import { createResearch } from './llm-research';
import { assembleRound, completeEntities, mergeToDelta, MIN_ENTITIES, normaliseEntities, normaliseReport, resolveRelation } from './llm-normalise';
import { castSchema, graphSchema, INTERVIEW_ANSWER_LIMIT, MAX_BATCH_RELATIONS, MAX_ENTITIES, MAX_GOALS, MAX_RELATIONS, MAX_ROUND_RELATIONS, mergeSchema, outlookSchema, reportSchema, roundSchema, surveySchema } from './llm-schemas';
import { batchLabel, MAX_RETRIES, settleBatches, toBatches, withFallback, type Pace } from './model-calls';
import type { EngineEvents, SimulationEngine } from './types';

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

/** Agents acting in one round, at most: more makes the round's answer long and slow. */
const MAX_ACTIVE_PER_ROUND = 9;
/** Rotation step through the cast between rounds, coprime with most cast sizes so everyone speaks. */
const ACTIVE_ROTATION_STEP = 5;
/** Feed posts a round reads: the recent conversation, not the whole history. */
const FEED_SIZE = 14;

/** The streamed world map may take longer as a whole: it is watched for silence instead. */
const STREAM_TIMEOUT_MS = 180_000;
/**
 * A stream that has not started for this long is given up on. Generous on
 * purpose: reasoning models think silently for 30 s or more before the first
 * token, and `withFallback` (model-calls.ts) already races another model sooner.
 */
const STREAM_FIRST_TOKEN_MS = 90_000;
/** A stream that started and then went quiet for this long has stalled. */
const STREAM_IDLE_MS = 25_000;

/** Smallest batch worth its own call: below it the repeated prompt costs more than it saves. */
const MIN_CAST_BATCH = 3;
/** Rounds split down to pairs: posts are short, so even two agents make a worthwhile call. */
const MIN_ROUND_BATCH = 2;
/** An interview may look one or two things up before answering. */
const MAX_INTERVIEW_STEPS = 4;

/**
 * How freely each step writes: the map and the merge stay close to the text,
 * the forecast weighs evidence, the cast and the interviews need character,
 * and the rounds need the most variety between voices.
 */
const TEMPERATURE = { map: 0.3, merge: 0.3, forecast: 0.5, cast: 0.6, survey: 0.7, interview: 0.7, round: 0.8 } as const;

const SYSTEM = 'You run a social-simulation engine. '
    + 'You only ever answer with the requested JSON. '
    + 'Be concrete, terse and faithful to the seed text; never invent facts the seed or the feed does not support.';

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
            temperature: TEMPERATURE.map,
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

/** One structured call with the engine's defaults (system prompt, retries, the caller's abort signal). */
function callObject<SCHEMA extends z.ZodType>(schema: SCHEMA, prompt: string, temperature: number) {
    return (model: NamedModel['model'], abortSignal: AbortSignal) => generateObject({ model, schema, system: SYSTEM, prompt, abortSignal, maxRetries: MAX_RETRIES, temperature });
}

interface LlmEngineOptions {
    /** How many calls one step may run at once: rate limits and free daily quotas count requests. */
    readonly parallelism: number;
    /** The tools for one call; when given, the engine also gets a research step. */
    readonly createToolKit?: () => ToolKit;
    /** Ties the world map should hold at least. */
    readonly minRelations?: number;
    /** Nodes the world map should hold at least (it may hold more, up to the usual cap). */
    readonly minEntities?: number;
}

/**
 * Builds the engine over a model list (the chosen model first, fallbacks
 * after). Each step is one call, or a few parallel ones, plus a transform of
 * what came back.
 */
export function createLlmEngine(models: readonly NamedModel[], events: EngineEvents, { parallelism, createToolKit, minRelations = DEFAULT_MIN_RELATIONS, minEntities = DEFAULT_MIN_ENTITIES }: LlmEngineOptions): SimulationEngine {
    const pace: Pace = { typicalMs: 0 };
    // The usual caps bound a plain map's length; a bigger world asked for in the settings lifts them.
    const maxEntities = Math.max(MAX_ENTITIES, minEntities);
    const maxRelations = Math.max(MAX_RELATIONS, minRelations);
    const engine: SimulationEngine = {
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
                        prompt: mapPrompt(seed, question, { minEntities, maxEntities, minRelations }),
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
            const { entities, slugOf } = normaliseEntities(object.entities.slice(0, maxEntities));
            if (entities.length < MIN_ENTITIES) throw new Error('The model found too few entities in the seed. Try a longer or more concrete story.');
            const relations = object.relations.slice(0, maxRelations).flatMap((relation) => resolveRelation(relation, slugOf) ?? []);
            return { entities, relations: dedupeById(relations) };
        },

        async castAgents(graph, seed, question, signal) {
            const speakers = graph.entities.filter((entity) => canSpeakKind(entity.kind));
            const batches = toBatches(speakers, parallelism, MIN_CAST_BATCH);
            const answers = await settleBatches(batches.map((batch, index) => withFallback(models, signal, events, batchLabel('Casting personas', index, batches.length), callObject(castSchema, castPrompt(seed, question, batch), TEMPERATURE.cast), pace)), events, 'casting');
            const personas = answers.flatMap((answer) => answer.object.agents);
            // A speaker whose batch failed still joins, with the stance the world map gave it.
            return speakers.map((entity) => {
                const persona = personas.find((agent) => agent.entityId === entity.id);
                return {
                    id: `agent-${entity.id}`,
                    entityId: entity.id,
                    name: entity.name,
                    role: persona?.role ?? entity.kind,
                    influence: entity.influence,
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
            // Every batch reads the same feed, so splitting the cast changes nothing a reply could see.
            const batches = toBatches(active, parallelism, MIN_ROUND_BATCH);
            if (batches.length === 0 || batches[0].length === 0) return { posts: [], newRelations: [], stances: {}, summary: { index: round, headline: 'Nobody spoke this round.', mood: 0 }};
            const answers = await settleBatches(batches.map((batch, index) => withFallback(models, signal, events, batchLabel('Writing the round', index, batches.length), callObject(roundSchema, roundPrompt({ question, round, totalRounds, batch, agents, feed, injectedEvents, isOneOfSeveral: batches.length > 1, maxNewRelations: batches.length > 1 ? MAX_BATCH_RELATIONS : MAX_ROUND_RELATIONS }), TEMPERATURE.round), pace)), events, 'round');
            return assembleRound(answers.map((answer) => answer.object), context, feed);
        },

        async writeReport(context, rounds) {
            const { agents, posts, question, signal } = context;
            const finalMood = rounds[rounds.length - 1]?.mood ?? 0;
            const evidence = forecastEvidence(question, context.research, rounds, agents, posts);
            // The two halves of the report are written at the same time; the outlook is optional.
            const verdictCall = withFallback(models, signal, events, 'Writing the forecast', callObject(reportSchema, verdictPrompt(evidence), TEMPERATURE.forecast), pace);
            const outlookCall = withFallback(models, signal, events, 'Writing the outlook', callObject(outlookSchema, outlookPrompt(evidence), TEMPERATURE.forecast), pace);
            const [verdict, outlook] = await Promise.allSettled([verdictCall, outlookCall]);
            if (verdict.status === 'rejected') throw verdict.reason;
            const closing = outlook.status === 'fulfilled' ? outlook.value.object.markdown.trim() : '';
            const report = verdict.value.object;
            return normaliseReport({ ...report, markdown: closing ? `${report.markdown.trim()}\n\n${closing}` : report.markdown }, rounds, posts, agents, finalMood);
        },

        async mergeInformation(text, context) {
            const { graph, question, signal } = context;
            const { object } = await withFallback(models, signal, events, 'Merging new information', callObject(mergeSchema, mergePrompt(graph, question, text), TEMPERATURE.merge), pace);
            return mergeToDelta(object, graph);
        },

        async survey(question, context) {
            const { agents, signal } = context;
            const batches = toBatches(agents, parallelism, MIN_CAST_BATCH);
            const answers = await settleBatches(batches.map((batch, index) => withFallback(models, signal, events, batchLabel('Running the survey', index, batches.length), callObject(surveySchema, surveyPrompt(context.question, question, batch), TEMPERATURE.survey), pace)), events, 'survey');
            const agentIds = new Set(agents.map((agent) => agent.id));
            return answers.flatMap((answer) => answer.object.answers).filter((answer) => agentIds.has(answer.agentId));
        },

        async interview(agent, question, context) {
            const own = context.posts.filter((post) => post.agentId === agent.id).map((post) => post.text);
            const system = interviewSystem(agent, context.question);
            const prompt = interviewPrompt(own, question);
            const toolKit = createToolKit?.();
            if (toolKit) {
                // With tools, the agent may check a fact before answering; the answer stays in character and under 400 characters.
                const { text } = await withFallback(models, context.signal, events, 'Interviewing', (model, callSignal) => generateText({
                    model,
                    system: `${system} You may use the tools (${toolKit.summary}) to check a fact first. Answer in at most 400 characters, first person.`,
                    prompt,
                    tools: toolKit.tools,
                    stopWhen: stepCountIs(MAX_INTERVIEW_STEPS),
                    abortSignal: callSignal,
                    maxRetries: MAX_RETRIES,
                    temperature: TEMPERATURE.interview,
                }), pace);
                return text.trim().slice(0, INTERVIEW_ANSWER_LIMIT) || '(no answer)';
            }
            const { object } = await withFallback(models, context.signal, events, 'Interviewing', (model, callSignal) => generateObject({
                model,
                schema: z.object({ answer: z.string().describe('<= 400 chars, first person') }),
                system,
                prompt,
                abortSignal: callSignal,
                maxRetries: MAX_RETRIES,
                temperature: TEMPERATURE.interview,
            }), pace);
            return object.answer;
        },
    };
    return createToolKit ? { ...engine, research: createResearch(models, events, pace, createToolKit) } : engine;
}

/** Rotates through the cast so every agent speaks over a run; higher influence speaks more often. */
function pickActive(agents: readonly Agent[], round: number): Agent[] {
    if (agents.length <= MAX_ACTIVE_PER_ROUND) return [...agents];
    const offset = (round * ACTIVE_ROTATION_STEP) % agents.length;
    const rotated = [...agents.slice(offset), ...agents.slice(0, offset)];
    return rotated.slice(0, MAX_ACTIVE_PER_ROUND);
}
