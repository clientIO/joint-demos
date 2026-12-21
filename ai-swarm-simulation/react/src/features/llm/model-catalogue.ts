import type { Provider } from '@/store/settings-slice';

/** A key may only travel over TLS, or to a local development server. */
export function isSafeBaseURL(value: string): boolean {
    try {
        const url = new URL(value);
        if (url.protocol === 'https:') return true;
        return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    } catch {
        return false;
    }
}


/** A model the engine menu offers. `group` splits a long list into sections. */
export interface ModelOption {
    readonly id: string;
    readonly label: string;
    readonly group?: string;
}

type CloudProvider = Exclude<Provider, 'offline'>;

/**
 * Shown before a live list arrives (and if fetching it fails). Ids are the
 * providers' current ones; the live lists below replace them as soon as a key
 * (or, for OpenRouter, nothing at all) lets us ask.
 */
export const DEFAULT_MODELS: Readonly<Record<CloudProvider, readonly ModelOption[]>> = {
    openrouter: [
        { id: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super (free)', group: 'Free' },
        { id: 'nvidia/nemotron-3-super-120b-a12b:free', label: 'Nemotron 3 Super 120B (free)', group: 'Free' },
        { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B (free)', group: 'Free' },
        { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5', group: 'Latest (paid)' },
        { id: 'openai/gpt-6.1-sol', label: 'GPT-6.1 Sol', group: 'Latest (paid)' },
    ],
    anthropic: [
        { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
        { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
        { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
        { id: 'claude-fable-5-1', label: 'Claude Fable 5.1' },
    ],
    openai: [
        { id: 'gpt-6.1-sol', label: 'gpt-6.1-sol' },
        { id: 'gpt-6-luna', label: 'gpt-6-luna' },
        { id: 'gpt-5.6-terra', label: 'gpt-5.6-terra' },
        { id: 'gpt-5.5', label: 'gpt-5.5' },
    ],
};

/** The OpenRouter models a run falls back through when nothing live is known yet. */
export const FALLBACK_FREE_MODELS = DEFAULT_MODELS.openrouter.filter((option) => option.group === 'Free');

const MAX_FREE = 10;
const MAX_PAID = 8;
const MAX_DIRECT = 14;
/** Providers whose newest paid models OpenRouter lists next to the free ones. */
const PAID_VENDORS = ['anthropic/', 'openai/', 'google/'];
/** OpenAI ids that are not chat models. */
const OPENAI_NON_CHAT = /(audio|image|realtime|tts|transcribe|whisper|search|embedding|instruct|moderation|dall-e|codex-mini)/;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

/** The `data` array of a models response, or nothing. */
function readData(body: unknown): readonly Record<string, unknown>[] {
    if (!isRecord(body) || !Array.isArray(body.data)) return [];
    return body.data.filter(isRecord);
}

function stringField(entry: Record<string, unknown>, key: string): string | undefined {
    const value = entry[key];
    return typeof value === 'string' ? value : undefined;
}

function numberField(entry: Record<string, unknown>, key: string): number {
    const value = entry[key];
    if (typeof value === 'number') return value;
    if (typeof value === 'string') return Date.parse(value) || 0;
    return 0;
}

async function getJson(url: string, headers: Record<string, string>): Promise<unknown> {
    const response = await fetch(url, { headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
}

/** Text-only output: image and audio generators cannot answer the engine's JSON. */
function writesTextOnly(entry: Record<string, unknown>): boolean {
    const architecture = entry.architecture;
    if (!isRecord(architecture) || !Array.isArray(architecture.output_modalities)) return true;
    return architecture.output_modalities.every((modality) => modality === 'text');
}

/** OpenRouter: free models able to return structured JSON first, then the newest paid models of the big vendors. */
async function fetchOpenRouter(): Promise<readonly ModelOption[]> {
    const data = readData(await getJson('https://openrouter.ai/api/v1/models', {})).filter(writesTextOnly);
    const parameters = (entry: Record<string, unknown>) => (Array.isArray(entry.supported_parameters) ? entry.supported_parameters : []);
    const score = (entry: Record<string, unknown>) => (parameters(entry).includes('structured_outputs') ? 2 : 0) + (parameters(entry).includes('response_format') ? 1 : 0);
    const label = (entry: Record<string, unknown>) => (stringField(entry, 'name') ?? stringField(entry, 'id') ?? '').replace(/\s*\(free\)\s*$/i, '');
    const free = data
        .filter((entry) => stringField(entry, 'id')?.endsWith(':free'))
        .toSorted((a, b) => score(b) - score(a) || numberField(b, 'context_length') - numberField(a, 'context_length'))
        .slice(0, MAX_FREE)
        .map((entry) => ({ id: stringField(entry, 'id') ?? '', label: `${label(entry)} (free)`, group: 'Free' }));
    const paid = data
        .filter((entry) => {
            const id = stringField(entry, 'id') ?? '';
            return PAID_VENDORS.some((vendor) => id.startsWith(vendor)) && !id.includes(':') && score(entry) > 0;
        })
        .toSorted((a, b) => numberField(b, 'created') - numberField(a, 'created'))
        .slice(0, MAX_PAID)
        .map((entry) => ({ id: stringField(entry, 'id') ?? '', label: label(entry), group: 'Latest (paid)' }));
    return free.length + paid.length > 0 ? [...free, ...paid] : DEFAULT_MODELS.openrouter;
}

/** Anthropic: the models this key can use, newest first. */
async function fetchAnthropic(apiKey: string): Promise<readonly ModelOption[]> {
    const body = await getJson('https://api.anthropic.com/v1/models?limit=100', {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
    });
    return readData(body)
        .toSorted((a, b) => numberField(b, 'created_at') - numberField(a, 'created_at'))
        .slice(0, MAX_DIRECT)
        .flatMap((entry) => {
            const id = stringField(entry, 'id');
            return id ? [{ id, label: stringField(entry, 'display_name') ?? id }] : [];
        });
}

/** OpenAI: the chat models this key can use, newest first. */
async function fetchOpenAI(apiKey: string, baseURL: string): Promise<readonly ModelOption[]> {
    const root = (baseURL.trim() || 'https://api.openai.com/v1').replace(/\/$/, '');
    const body = await getJson(`${root}/models`, { Authorization: `Bearer ${apiKey}` });
    return readData(body)
        .filter((entry) => {
            const id = stringField(entry, 'id') ?? '';
            return /^(gpt-|o\d)/.test(id) && !OPENAI_NON_CHAT.test(id);
        })
        .toSorted((a, b) => numberField(b, 'created') - numberField(a, 'created'))
        .slice(0, MAX_DIRECT)
        .flatMap((entry) => {
            const id = stringField(entry, 'id');
            return id ? [{ id, label: id }] : [];
        });
}

const cache = new Map<string, Promise<readonly ModelOption[] | null>>();

/**
 * The live model list for a provider, memoised per provider and key, or `null`
 * when there is none to be had (no key, an unsafe base URL, a failed request):
 * the menu then keeps showing the defaults and leaves the chosen model alone.
 */
export function fetchModels(provider: CloudProvider, apiKey: string, baseURL = ''): Promise<readonly ModelOption[] | null> {
    const key = apiKey.trim();
    if (provider !== 'openrouter' && !key) return Promise.resolve(null);
    // The key travels with the request: never to a plain-http remote host.
    if (provider === 'openai' && baseURL.trim() && !isSafeBaseURL(baseURL.trim())) return Promise.resolve(null);
    const cacheKey = `${provider}|${key.slice(-8)}|${baseURL}`;
    let pending = cache.get(cacheKey);
    if (!pending) {
        const request = provider === 'openrouter' ? fetchOpenRouter() : provider === 'anthropic' ? fetchAnthropic(key) : fetchOpenAI(key, baseURL);
        pending = request
            .then((models) => (models.length > 0 ? models : null))
            .catch(() => {
                cache.delete(cacheKey);
                return null;
            });
        cache.set(cacheKey, pending);
    }
    return pending;
}
