import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { generateObject, type generateText } from 'ai';
import { z } from 'zod';
import type { SettingsState } from '@/store/settings-slice';
import { PROVIDER_LABEL } from './models';
import { FALLBACK_FREE_MODELS, isSafeBaseURL } from './model-catalogue';

/** The model type the AI SDK's text/object calls accept. */
export type ChatModel = Parameters<typeof generateText>[0]['model'];

/** A model with the id the UI knows it by. */
export interface NamedModel {
    readonly id: string;
    readonly model: ChatModel;
}

/** How many free models a run may fall through before giving up. */
const MAX_FALLBACKS = 4;
/** A probe must answer within this long to count as working. */
const PROBE_TIMEOUT_MS = 25_000;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

/** OpenRouter's answer when a model refuses the reasoning setting it was sent. */
const REASONING_REFUSED = /reasoning/i;

/**
 * A `fetch` for OpenRouter that keeps models from thinking at length before
 * they answer: the simulation needs no chain of thought, and thinking tokens
 * are most of the wait. Measured on the world-map prompt:
 * - free models are mostly reasoning models: Nemotron 3.5 spent 4,365 of 6,708
 *   tokens thinking (40 s) and answered in 13 s with reasoning switched off;
 * - paid models often refuse "off" (400 "reasoning is mandatory") but accept a
 *   minimal effort: Claude Sonnet 5.5 20 s to 15 s, GPT-6.1 Sol 44 s to 29 s.
 * A model that refuses the setting anyway is asked again without it.
 */
export function withLightReasoning(baseFetch: typeof fetch = globalThis.fetch): typeof fetch {
    return async(input, init) => {
        if (typeof init?.body !== 'string') return baseFetch(input, init);
        const body: unknown = JSON.parse(init.body);
        if (!isRecord(body) || typeof body.model !== 'string' || 'reasoning' in body) return baseFetch(input, init);
        const reasoning = body.model.endsWith(':free') ? { enabled: false } : { effort: 'minimal' };
        const response = await baseFetch(input, { ...init, body: JSON.stringify({ ...body, reasoning }) });
        if (response.status !== 400) return response;
        return REASONING_REFUSED.test(await response.clone().text()) ? baseFetch(input, init) : response;
    };
}


/**
 * Builds the AI SDK model for the chosen provider, or `null` for the built-in
 * engine. Every real provider is called straight from the browser: OpenRouter
 * sends CORS headers; Anthropic needs the dangerous-direct-browser-access opt-in
 * (demo only: production proxies); OpenAI blocks browser calls, so it needs a
 * CORS-permissive base URL (which also makes Groq / Gemini / a local server work).
 */
export function createModel(settings: SettingsState, modelId: string = settings.model): ChatModel | null {
    const { provider } = settings;
    if (provider === 'offline') return null;
    const apiKey = settings.keys[provider].trim();
    if (!apiKey) throw new Error(`${PROVIDER_LABEL[provider]} needs an API key: add one in the Engine menu, top right.`);
    switch (provider) {
        case 'anthropic':
            return createAnthropic({ apiKey, headers: { 'anthropic-dangerous-direct-browser-access': 'true' }})(modelId);
        case 'openrouter':
            return createOpenAI({ apiKey, baseURL: 'https://openrouter.ai/api/v1', fetch: withLightReasoning() }).chat(modelId);
        case 'openai': {
            const baseURL = settings.openaiBaseURL.trim();
            if (baseURL && !isSafeBaseURL(baseURL)) {
                throw new Error('The base URL must use https (http is allowed for localhost only): the key travels with every request.');
            }
            return createOpenAI({ apiKey, ...(baseURL ? { baseURL } : {}) }).chat(modelId);
        }
    }
}

/**
 * The chosen model first, then: on OpenRouter only: the rest of the live free
 * catalogue, so a rate-limited free model hands the call to the next one.
 */
export function createModels(settings: SettingsState): readonly NamedModel[] {
    const primary = createModel(settings);
    if (!primary) return [];
    const models: NamedModel[] = [{ id: settings.model, model: primary }];
    if (settings.provider === 'openrouter') {
        const catalogue = settings.openrouterCatalogue.length > 0 ? settings.openrouterCatalogue : FALLBACK_FREE_MODELS.map((entry) => entry.id);
        for (const id of catalogue) {
            if (id === settings.model || models.length > MAX_FALLBACKS) continue;
            const model = createModel(settings, id);
            if (model) models.push({ id, model });
        }
    }
    return models;
}

const probeSchema = z.object({ answer: z.literal('pong') });

/** One tiny structured call: proves the key, the model and JSON output work. Returns the latency in ms. */
export async function probeModel(settings: SettingsState): Promise<number> {
    const model = createModel(settings);
    if (!model) return 0;
    const started = Date.now();
    await generateObject({
        model,
        schema: probeSchema,
        prompt: 'Reply with the JSON object {"answer":"pong"}.',
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return Date.now() - started;
}
