import { APICallError } from 'ai';
import { MockLanguageModelV3, simulateReadableStream } from 'ai/test';
import type { LanguageModelV3CallOptions, LanguageModelV3GenerateResult, LanguageModelV3StreamPart } from '@ai-sdk/provider';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Agent, Post } from '@/features/model';
import { distinctSources } from '@/features/tools/sources';
import { buildToolKit } from '@/features/tools/swarm-tools';
import { createLlmEngine } from './llm-engine';
import type { EngineEvents, ExtractedEntity, RoundContext, WorldGraph } from './types';

const USAGE = {
    inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 20, text: 20, reasoning: undefined },
};

/** A model answer carrying `value` as its JSON text. */
function answer(value: unknown): LanguageModelV3GenerateResult {
    return { content: [{ type: 'text', text: JSON.stringify(value) }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] };
}

/** Every text part of the prompt a model was called with. */
function promptOf(options: LanguageModelV3CallOptions): string {
    return options.prompt.flatMap((message) => (typeof message.content === 'string' ? [message.content] : message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])))).join('\n');
}

/** Agent ids listed in a round or survey prompt ("- agent-x | Name | …"). */
function agentIdsIn(prompt: string): string[] {
    return [...prompt.matchAll(/^- (agent-[\w-]+) \|/gm)].map((match) => match[1]);
}

function apiError(statusCode: number): APICallError {
    // isRetryable false: the SDK's own retry (with its backoff) stays out of the test.
    return new APICallError({ message: `HTTP ${statusCode}`, url: 'https://example.test', requestBodyValues: {}, statusCode, isRetryable: false });
}

/** A model call that only ends when its request is aborted. */
function hangUntilAborted(options: LanguageModelV3CallOptions): Promise<never> {
    return new Promise((_resolve, reject) => {
        options.abortSignal?.addEventListener('abort', () => reject(options.abortSignal?.reason), { once: true });
    });
}

function recordEvents() {
    const warnings: string[] = [];
    const outcomes: string[] = [];
    const events: EngineEvents = {
        info: () => undefined,
        warn: (text) => warnings.push(text),
        modelCall: () => undefined,
        modelDone: (_label, modelId, _ms, _tokens, outcome) => outcomes.push(`${modelId}:${outcome}`),
    };
    return { events, warnings, outcomes };
}

const ENTITIES: readonly ExtractedEntity[] = Array.from({ length: 9 }, (_, index) => ({
    id: `actor-${index}`,
    name: `Actor ${index}`,
    kind: index % 2 === 0 ? 'person' : 'organization',
    summary: 'Someone in the story.',
    influence: 0.5,
    stance: index % 3 === 0 ? -0.5 : 0.4,
}));
const AGENTS: readonly Agent[] = ENTITIES.map((entity) => ({ id: `agent-${entity.id}`, entityId: entity.id, name: entity.name, role: 'Resident', influence: entity.influence, voice: 'plain', goals: [], stance: entity.stance }));
const GRAPH: WorldGraph = { entities: ENTITIES, relations: [] };

function roundContext(overrides: Partial<RoundContext> = {}): RoundContext {
    return { round: 1, totalRounds: 3, question: 'Will it pass?', seed: 'A story.', graph: GRAPH, agents: AGENTS, posts: [], injectedEvents: [], signal: new AbortController().signal, ...overrides };
}

/** A round answer with one post per agent the prompt lists, plus one from an agent that does not exist. */
function roundAnswer(prompt: string, mood: number) {
    const ids = agentIdsIn(prompt);
    return {
        posts: [...ids.map((agentId) => ({ agentId, text: `${agentId} speaks`, sentiment: mood })), { agentId: 'agent-ghost', text: 'not real', sentiment: 0 }],
        stances: ids.map((agentId) => ({ agentId, stance: mood })),
        newRelations: [{ source: 'actor-0', target: 'actor-1', label: 'backed', weight: 0.5 }],
        headline: `headline ${mood}`,
        mood,
    };
}

afterEach(() => {
    vi.useRealTimers();
});

describe('schemas', () => {
    it('never send maxItems (Gemini rejects large ones with 400 INVALID_ARGUMENT)', async() => {
        const model = new MockLanguageModelV3({ doGenerate: (options) => Promise.resolve(answer(roundAnswer(promptOf(options), 0))) });
        await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1 }).runRound(roundContext());
        const formats = model.doGenerateCalls.map((call) => JSON.stringify(call.responseFormat));
        expect(formats.length).toBeGreaterThan(0);
        for (const format of formats) expect(format).not.toContain('maxItems');
    });

    it('trims an over-long world map instead of failing it', async() => {
        const entities = Array.from({ length: 40 }, (_, index) => ({ id: `e-${index}`, name: `Entity ${index}`, kind: 'person', summary: '', influence: 0.5, stance: 0 }));
        const text = JSON.stringify({ entities, relations: [] });
        const chunks: LanguageModelV3StreamPart[] = [
            { type: 'stream-start', warnings: [] },
            { type: 'text-start', id: 't' },
            { type: 'text-delta', id: 't', delta: text },
            { type: 'text-end', id: 't' },
            { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage: USAGE },
        ];
        const model = new MockLanguageModelV3({ doStream: { stream: simulateReadableStream({ chunks, initialDelayInMs: null, chunkDelayInMs: null }) }});
        const graph = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1 }).extractGraph('seed', 'q', new AbortController().signal);
        expect(graph.entities).toHaveLength(32);
        expect(JSON.stringify(model.doStreamCalls[0].responseFormat)).not.toContain('maxItems');
    });
});

describe('model fallback', () => {
    it('hands a rate-limited call to the next model', async() => {
        const busy = new MockLanguageModelV3({ modelId: 'busy', doGenerate: () => Promise.reject(apiError(429)) });
        const spare = new MockLanguageModelV3({ modelId: 'spare', doGenerate: answer({ answer: 'From the spare model.' }) });
        const { events, warnings } = recordEvents();
        const engine = createLlmEngine([{ id: 'busy', model: busy }, { id: 'spare', model: spare }], events, { parallelism: 1 });

        await expect(engine.interview(AGENTS[0], 'Why?', roundContext())).resolves.toBe('From the spare model.');
        expect(warnings.some((text) => text.startsWith('busy failed (429'))).toBe(true);
    });

    it('moves on when a model is gone or cannot answer in JSON (404, 400)', async() => {
        const gone = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(404)) });
        const noJson = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(400)) });
        const working = new MockLanguageModelV3({ doGenerate: answer({ answer: 'third time' }) });
        const engine = createLlmEngine([{ id: 'gone', model: gone }, { id: 'no-json', model: noJson }, { id: 'working', model: working }], recordEvents().events, { parallelism: 1 });
        await expect(engine.interview(AGENTS[0], 'Why?', roundContext())).resolves.toBe('third time');
    });

    it('returns a quiet round instead of throwing when nobody can speak', async() => {
        const model = new MockLanguageModelV3({ doGenerate: answer({}) });
        const result = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 }).runRound(roundContext({ agents: [] }));
        expect(result.posts).toEqual([]);
        expect(model.doGenerateCalls).toHaveLength(0);
    });

    it('stops on an error another model cannot fix (a bad key)', async() => {
        const unauthorised = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(401)) });
        const spare = new MockLanguageModelV3({ doGenerate: answer({ answer: 'unused' }) });
        const engine = createLlmEngine([{ id: 'first', model: unauthorised }, { id: 'spare', model: spare }], recordEvents().events, { parallelism: 1 });

        await expect(engine.interview(AGENTS[0], 'Why?', roundContext())).rejects.toMatchObject({ statusCode: 401 });
        expect(spare.doGenerateCalls).toHaveLength(0);
    });

    it('races a slow model against the next one and aborts the loser', async() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        let slowSignal: AbortSignal | undefined;
        const slow = new MockLanguageModelV3({
            doGenerate: (options) => {
                slowSignal = options.abortSignal;
                return hangUntilAborted(options);
            },
        });
        const fast = new MockLanguageModelV3({ doGenerate: answer({ answer: 'The fast one.' }) });
        const { events, outcomes } = recordEvents();
        const engine = createLlmEngine([{ id: 'slow', model: slow }, { id: 'fast', model: fast }], events, { parallelism: 1 });

        const pending = engine.interview(AGENTS[0], 'Why?', roundContext());
        await vi.advanceTimersByTimeAsync(25_000);

        await expect(pending).resolves.toBe('The fast one.');
        expect(slowSignal?.aborted).toBe(true);
        await vi.waitFor(() => expect(outcomes).toEqual(['fast:answered', 'slow:cancelled']));
    });

    it('waits longer before racing once it has seen that the model is slow but steady', async() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const steady = new MockLanguageModelV3({
            doGenerate: () => new Promise((resolve) => setTimeout(() => resolve(answer({ answer: 'steady' })), 40_000)),
        });
        // The spare is busy the first time it is raced, so the steady model's 40 s answer is what the engine learns.
        const spare = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(503)) });
        const engine = createLlmEngine([{ id: 'steady', model: steady }, { id: 'spare', model: spare }], recordEvents().events, { parallelism: 1 });

        const first = engine.interview(AGENTS[0], 'One?', roundContext());
        await vi.advanceTimersByTimeAsync(40_000);
        await expect(first).resolves.toBe('steady');
        expect(spare.doGenerateCalls).toHaveLength(1);

        // Now a 40 s answer is normal: no race at 25 s (it would start at 60 s).
        const second = engine.interview(AGENTS[0], 'Two?', roundContext());
        await vi.advanceTimersByTimeAsync(40_000);
        await expect(second).resolves.toBe('steady');
        expect(spare.doGenerateCalls).toHaveLength(1);
    });

    it('fails with the last error when every model fails', async() => {
        const first = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(503)) });
        const second = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(429)) });
        const engine = createLlmEngine([{ id: 'a', model: first }, { id: 'b', model: second }], recordEvents().events, { parallelism: 1 });

        await expect(engine.interview(AGENTS[0], 'Why?', roundContext())).rejects.toMatchObject({ statusCode: 429 });
    });
});

describe('parallel rounds', () => {
    it('splits the acting agents across parallel calls and merges their answers', async() => {
        let inFlight = 0;
        let peak = 0;
        const moods = [0.6, -0.2, 0.1];
        let callIndex = 0;
        const model = new MockLanguageModelV3({
            doGenerate: async(options) => {
                inFlight += 1;
                peak = Math.max(peak, inFlight);
                const mood = moods[callIndex++];
                await new Promise((resolve) => setTimeout(resolve, 5));
                inFlight -= 1;
                return answer(roundAnswer(promptOf(options), mood));
            },
        });
        const engine = createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 });

        const result = await engine.runRound(roundContext());

        expect(model.doGenerateCalls).toHaveLength(3);
        expect(peak).toBe(3);
        // Every acting agent spoke exactly once; the invented author was dropped.
        expect(result.posts.map((post) => post.agentId).toSorted()).toEqual(AGENTS.map((agent) => agent.id).toSorted());
        expect(new Set(result.posts.map((post) => post.id)).size).toBe(result.posts.length);
        // Batches alternate in the feed instead of arriving as three blocks.
        expect(result.posts[0].agentId).not.toBe(result.posts[1].agentId);
        // The same tie proposed by three batches lands once.
        expect(result.newRelations).toHaveLength(1);
        expect(result.summary.headline).toBe('headline 0.6');
        expect(result.summary.mood).toBeCloseTo((0.6 - 0.2 + 0.1) / 3);
        expect(Object.keys(result.stances)).toHaveLength(AGENTS.length);
    });

    it('keeps the round when one batch fails, and fails only when all do', async() => {
        const failFirstBatch = new MockLanguageModelV3({
            doGenerate: (options) => {
                const prompt = promptOf(options);
                return agentIdsIn(prompt).includes(AGENTS[0].id) ? Promise.reject(apiError(400)) : Promise.resolve(answer(roundAnswer(prompt, 0.2)));
            },
        });
        const { events, warnings } = recordEvents();
        const result = await createLlmEngine([{ id: 'm', model: failFirstBatch }], events, { parallelism: 3 }).runRound(roundContext());
        expect(result.posts.length).toBeGreaterThan(0);
        expect(result.posts.some((post) => post.agentId === AGENTS[0].id)).toBe(false);
        expect(warnings).toContain('1 of 3 round batches failed; carrying on with the rest');

        const failAll = new MockLanguageModelV3({ doGenerate: () => Promise.reject(apiError(400)) });
        await expect(createLlmEngine([{ id: 'm', model: failAll }], recordEvents().events, { parallelism: 3 }).runRound(roundContext())).rejects.toMatchObject({ statusCode: 400 });
    });

    it('drops replies to posts outside the feed', async() => {
        const feedPost: Post = { id: 'post-0-a', round: 0, agentId: AGENTS[1].id, text: 'Earlier', sentiment: 0, createdAt: 0 };
        const model = new MockLanguageModelV3({
            doGenerate: answer({
                posts: [{ agentId: AGENTS[0].id, text: 'reply', replyTo: 'post-0-a', sentiment: 0 }, { agentId: AGENTS[2].id, text: 'stray', replyTo: 'post-unknown', sentiment: 0 }],
                stances: [],
                newRelations: [],
                headline: 'h',
                mood: 0,
            }),
        });
        const result = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1 }).runRound(roundContext({ posts: [feedPost] }));
        expect(result.posts.map((post) => post.replyTo)).toEqual(['post-0-a', undefined]);
    });
});

describe('casting', () => {
    it('casts in parallel batches and keeps the mapped stance for a speaker whose batch failed', async() => {
        const model = new MockLanguageModelV3({
            doGenerate: (options) => {
                const prompt = promptOf(options);
                if (prompt.includes('- actor-0:')) return Promise.reject(apiError(400));
                const ids = [...prompt.matchAll(/^- (actor-\d+):/gm)].map((match) => match[1]);
                return Promise.resolve(answer({ agents: ids.map((entityId) => ({ entityId, role: 'Cast', voice: 'sharp', goals: ['win'], stance: 0.9 })) }));
            },
        });
        const agents = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 }).castAgents(GRAPH, 'seed', 'q', new AbortController().signal);

        expect(model.doGenerateCalls).toHaveLength(3);
        expect(agents).toHaveLength(ENTITIES.length);
        const uncast = agents.find((agent) => agent.entityId === 'actor-0');
        expect(uncast?.stance).toBe(ENTITIES[0].stance);
        expect(uncast?.voice).toBe('plain-spoken');
        expect(agents.find((agent) => agent.entityId === 'actor-8')?.stance).toBe(0.9);
    });
});

describe('streaming world map', () => {
    const graphAnswer = {
        entities: [
            { id: 'PERSON_001', name: 'Dana Whitfield', kind: 'person', summary: 'Mayor.', influence: 0.9, stance: 0.7 },
            { id: 'ORG_002', name: 'Quay Traders', kind: 'organization', summary: 'Shop owners.', influence: 0.6, stance: -0.6 },
            { id: 'world', name: 'Reserved', kind: 'topic', summary: 'Must be dropped.', influence: 0.1, stance: 0 },
            { id: 'PLACE_003', name: 'Harbor City', kind: 'place', summary: 'The city.', influence: 0.5, stance: 0 },
        ],
        relations: [
            { source: 'PERSON_001', target: 'ORG_002', label: 'argues with', weight: 0.8 },
            { source: 'Harbor City', target: 'PERSON_001', label: 'governed by', weight: 0.5 },
            { source: 'PERSON_001', target: 'NOBODY', label: 'dangling', weight: 0.5 },
        ],
    };

    function streamOf(text: string, pieceLength: number) {
        const pieces = text.match(new RegExp(`[\\s\\S]{1,${pieceLength}}`, 'g')) ?? [];
        const chunks: LanguageModelV3StreamPart[] = [
            { type: 'stream-start', warnings: [] },
            { type: 'text-start', id: 't' },
            ...pieces.map((delta): LanguageModelV3StreamPart => ({ type: 'text-delta', id: 't', delta })),
            { type: 'text-end', id: 't' },
            { type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage: USAGE },
        ];
        return { stream: simulateReadableStream({ chunks, initialDelayInMs: null, chunkDelayInMs: null }) };
    }

    it('reports entities while the answer streams and remaps invented ids', async() => {
        const model = new MockLanguageModelV3({ doStream: streamOf(JSON.stringify(graphAnswer), 12) });
        const progress: number[] = [];
        const graph = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1 }).extractGraph('seed', 'q', new AbortController().signal, (entities) => progress.push(entities.length));

        // Entities show up one by one, before the answer is complete.
        expect(progress.length).toBeGreaterThan(1);
        expect(progress).toEqual(progress.toSorted((a, b) => a - b));
        expect(graph.entities.map((entity) => entity.id)).toEqual(['person-001', 'org-002', 'place-003']);
        expect(graph.relations.map((relation) => `${relation.source}>${relation.target}`)).toEqual(['person-001>org-002', 'place-003>person-001']);
    });

    it('races a model that is still thinking against the next one', async() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        let thinkingSignal: AbortSignal | undefined;
        const thinking = new MockLanguageModelV3({
            doStream: (options) => {
                thinkingSignal = options.abortSignal;
                return hangUntilAborted(options);
            },
        });
        const working = new MockLanguageModelV3({ doStream: streamOf(JSON.stringify(graphAnswer), 40) });
        const { events, warnings, outcomes } = recordEvents();
        const pending = createLlmEngine([{ id: 'thinking', model: thinking }, { id: 'working', model: working }], events, { parallelism: 1 }).extractGraph('seed', 'q', new AbortController().signal);

        // Before the hedge only the first model runs: a slow first token is not a failure.
        await vi.advanceTimersByTimeAsync(24_000);
        expect(working.doStreamCalls).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(1_000);

        await expect(pending).resolves.toMatchObject({ entities: expect.arrayContaining([expect.objectContaining({ id: 'person-001' })]) });
        expect(thinkingSignal?.aborted).toBe(true);
        expect(warnings).toEqual([]);
        await vi.waitFor(() => expect(outcomes).toEqual(['working:answered', 'thinking:cancelled']));
    });

    it('gives up on a stream that stalls mid-answer', async() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        const half = JSON.stringify(graphAnswer).slice(0, 120);
        const stalled = new MockLanguageModelV3({
            doStream: (options) => Promise.resolve({
                stream: new ReadableStream<LanguageModelV3StreamPart>({
                    start(controller) {
                        controller.enqueue({ type: 'stream-start', warnings: [] });
                        controller.enqueue({ type: 'text-start', id: 't' });
                        controller.enqueue({ type: 'text-delta', id: 't', delta: half });
                        options.abortSignal?.addEventListener('abort', () => controller.error(options.abortSignal?.reason), { once: true });
                    },
                }),
            }),
        });
        const { events, warnings } = recordEvents();
        const pending = createLlmEngine([{ id: 'stalled', model: stalled }], events, { parallelism: 1 }).extractGraph('seed', 'q', new AbortController().signal);
        const settled = pending.catch((error: unknown) => error);
        await vi.advanceTimersByTimeAsync(26_000);

        expect(await settled).toMatchObject({ name: 'TimeoutError' });
        expect(warnings.some((text) => text.startsWith('stalled failed (TimeoutError)'))).toBe(true);
    });

    it('rejects a map with too few entities', async() => {
        const model = new MockLanguageModelV3({ doStream: streamOf(JSON.stringify({ entities: [graphAnswer.entities[0]], relations: [] }), 50) });
        await expect(createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1 }).extractGraph('seed', 'q', new AbortController().signal)).rejects.toThrow(/too few entities/);
    });
});

describe('forecast', () => {
    const rounds = [{ index: 1, headline: 'Loud', mood: -0.4 }];

    it('writes the verdict and the outlook in parallel and joins them', async() => {
        const model = new MockLanguageModelV3({
            doGenerate: (options) => Promise.resolve(promptOf(options).includes('closing section')
                ? answer({ markdown: '**Outlook.** Risks ahead.' })
                : answer({ verdict: 'No, the council will defer the vote to next year', confidence: 0.7, markdown: '**What happened.** A split.' })),
        });
        const report = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 }).writeReport(roundContext(), rounds);

        expect(model.doGenerateCalls).toHaveLength(2);
        // A sentence-long verdict becomes a label and leads the body.
        expect(report.verdict).toBe('Likely no');
        expect(report.markdown).toMatch(/^\*\*No, the council will defer/);
        expect(report.markdown).toContain('**What happened.** A split.');
        expect(report.markdown).toContain('**Outlook.** Risks ahead.');
    });

    it('trusts a confident body over a contradictory "Too close to call" label', async() => {
        const model = new MockLanguageModelV3({
            doGenerate: (options) => Promise.resolve(promptOf(options).includes('closing section')
                ? answer({ markdown: 'Risks.' })
                : answer({ verdict: 'Too close to call', confidence: 0.85, markdown: '## London will not raise the congestion charge again before 2028\n\nBecause.' })),
        });
        const report = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 }).writeReport(roundContext(), rounds);
        expect(report.verdict).toBe('Likely no');
    });

    it('reads the direction of a sentence-long verdict instead of falling back to the mood', async() => {
        const model = new MockLanguageModelV3({
            doGenerate: (options) => Promise.resolve(promptOf(options).includes('closing section')
                ? answer({ markdown: 'Risks.' })
                : answer({ verdict: 'London will not raise the congestion charge again before 2028', confidence: 0.75, markdown: '**Stalled.** Nothing moved.' })),
        });
        // The swarm's mood leans the other way (+0.4): the model's own conclusion still decides.
        const report = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 }).writeReport(roundContext(), [{ index: 1, headline: 'h', mood: 0.4 }]);
        expect(report.verdict).toBe('Likely no');
    });

    it('still delivers the forecast when the outlook fails', async() => {
        const model = new MockLanguageModelV3({
            doGenerate: (options) => (promptOf(options).includes('closing section')
                ? Promise.reject(apiError(400))
                : Promise.resolve(answer({ verdict: 'Leans no', confidence: 0.6, markdown: '' }))),
        });
        const report = await createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 3 }).writeReport(roundContext(), rounds);
        expect(report.verdict).toBe('Leans no');
        expect(report.confidence).toBe(0.6);
        // An empty body falls back to the round headlines instead of a blank report.
        expect(report.markdown).toContain('R1: Loud');
    });
});

describe('research with tools', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('lets the model call a tool, then returns its brief with the sources the tool read', async() => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ query: { pages: { '1': { index: 1, title: 'London congestion charge', fullurl: 'https://en.wikipedia.org/wiki/London_congestion_charge', extract: 'A daily fee of £18.' }}}}))));
        const turns: LanguageModelV3GenerateResult[] = [
            { content: [{ type: 'tool-call', toolCallId: 'call-1', toolName: 'search_wikipedia', input: JSON.stringify({ query: 'London congestion charge' }) }], finishReason: { unified: 'tool-calls', raw: undefined }, usage: USAGE, warnings: [] },
            { content: [{ type: 'text', text: '- The London charge is £18 a day [Wikipedia]' }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] },
        ];
        let turn = 0;
        const model = new MockLanguageModelV3({ doGenerate: () => Promise.resolve(turns[turn++]) });
        const logged: string[] = [];
        const engine = createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1, createToolKit: () => buildToolKit({ fetch: false, wikipedia: true, webSearch: null, mcpServers: [] }, (text) => logged.push(text)) });

        const research = await engine.research?.('A story about https://tfl.gov.uk', 'Will it pass?', new AbortController().signal);

        expect(research?.brief).toBe('- The London charge is £18 a day [Wikipedia]');
        expect(research?.sources).toEqual([{ title: 'London congestion charge', url: 'https://en.wikipedia.org/wiki/London_congestion_charge' }]);
        expect(logged).toEqual(['Tool · search_wikipedia: London congestion charge']);
        // The second turn saw the tool's answer.
        expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('A daily fee of £18.');
        // The research prompt names the links found in the story.
        expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toContain('Links in the story: https://tfl.gov.uk');
    });

    it('makes the last research step write the brief instead of searching on', async() => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ query: { pages: {}}}))));
        const toolCall: LanguageModelV3GenerateResult = { content: [{ type: 'tool-call', toolCallId: 'c', toolName: 'search_wikipedia', input: '{"query":"x"}' }], finishReason: { unified: 'tool-calls', raw: undefined }, usage: USAGE, warnings: [] };
        const model = new MockLanguageModelV3({ doGenerate: (options) => Promise.resolve(options.toolChoice?.type === 'none' ? answerText('- The brief [x](https://x.example)') : toolCall) });
        const engine = createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1, createToolKit: () => buildToolKit({ fetch: false, wikipedia: true, webSearch: null, mcpServers: [] }, () => undefined) });
        const research = await engine.research?.('story', 'q', new AbortController().signal);
        expect(research?.brief).toBe('- The brief [x](https://x.example)');
        expect(model.doGenerateCalls).toHaveLength(8);
    });

    it('returns null for a fictional story with nothing to find', async() => {
        const model = new MockLanguageModelV3({ doGenerate: answerText('Nothing found.') });
        const engine = createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1, createToolKit: () => buildToolKit({ fetch: true, wikipedia: false, webSearch: null, mcpServers: [] }, () => undefined) });
        await expect(engine.research?.('Harbor City, a made-up port', 'q', new AbortController().signal)).resolves.toBeNull();
    });

    it('drops sources cut short by truncation but keeps parent pages', () => {
        const urls = ['https://x.example/long-path', 'https://x.example/long', 'https://x.example', 'https://y.example', 'https://y.example'];
        expect(distinctSources(urls.map((url) => ({ title: 't', url }))).map((source) => source.url)).toEqual(['https://x.example/long-path', 'https://x.example', 'https://y.example']);
    });

    it('forces a tool call on the first research step, and retries without when the model refuses', async() => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ query: { pages: {}}}))));
        const choices: unknown[] = [];
        let call = 0;
        const model = new MockLanguageModelV3({
            doGenerate: (options) => {
                choices.push(options.toolChoice);
                call += 1;
                return call === 1 ? Promise.reject(apiError(400)) : Promise.resolve(answerText('- A fact [x](https://x.example)'));
            },
        });
        const engine = createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1, createToolKit: () => buildToolKit({ fetch: false, wikipedia: true, webSearch: null, mcpServers: [] }, () => undefined) });
        await engine.research?.('story', 'q', new AbortController().signal);
        expect(choices[0]).toEqual({ type: 'required' });
        expect(choices[1]).toEqual({ type: 'auto' });
    });

    it('points the research at the tool servers the user added', async() => {
        const model = new MockLanguageModelV3({ doGenerate: answerText('- A fact [x](https://x.example)') });
        const repoServer = { url: 'https://repo.example/mcp', serverName: 'Repo', tools: [{ name: 'ask', description: 'Ask about a repo', inputSchema: { type: 'object', properties: {}}}], callTool: () => Promise.resolve('answer') };
        const engine = createLlmEngine([{ id: 'm', model }], recordEvents().events, { parallelism: 1, createToolKit: () => buildToolKit({ fetch: false, wikipedia: false, webSearch: null, mcpServers: [repoServer] }, () => undefined) });
        await engine.research?.('A story about a library', 'q', new AbortController().signal);
        const prompt = JSON.stringify(model.doGenerateCalls[0].prompt);
        expect(prompt).toContain('The user added these tool servers for this run');
        expect(prompt).toContain('Repo: mcp1_ask');
    });

    it('has no research step without tools', () => {
        const engine = createLlmEngine([{ id: 'm', model: new MockLanguageModelV3() }], recordEvents().events, { parallelism: 1 });
        expect(engine.research).toBeUndefined();
    });
});

function answerText(text: string): LanguageModelV3GenerateResult {
    return { content: [{ type: 'text', text }], finishReason: { unified: 'stop', raw: undefined }, usage: USAGE, warnings: [] };
}
