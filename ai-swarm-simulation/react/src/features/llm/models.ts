import type { Provider } from '@/store/settings-slice';
import { DEFAULT_MODELS, type ModelOption } from './model-catalogue';
import { messageOf } from '@/features/errors';

/**
 * Provider catalogue and error mapping. Kept free of any AI SDK import so the
 * menu and the run hook stay in the main bundle while the SDK loads lazily.
 */
export const PROVIDER_LABEL: Readonly<Record<Provider, string>> = {
    offline: 'Built-in engine',
    openrouter: 'OpenRouter',
    anthropic: 'Anthropic',
    openai: 'OpenAI',
};


/** Models shown for a provider before its live list arrives. */
export const PROVIDER_MODELS: Readonly<Record<Provider, readonly ModelOption[]>> = {
    offline: [{ id: 'offline', label: 'Deterministic, no key' }],
    ...DEFAULT_MODELS,
};

/** Narrows a select's value to a known provider. */
export function isProvider(value: string): value is Provider {
    return value in PROVIDER_LABEL;
}

const RE = {
    apiKey: /api key|unauthor|invalid.*key/i,
    notFound: /model.*(not found|does not exist)|not_found/i,
    rateLimit: /rate.?limit|temporarily/i,
    credits: /credit|quota|billing|insufficient|balance/i,
    cors: /failed to fetch|load failed|networkerror|cors/i,
};

/**
 * The provider's own explanation, dug out of the response body the AI SDK
 * keeps on its errors (OpenRouter wraps upstream errors in `error.metadata.raw`).
 */
function readProviderMessage(error: unknown): string | undefined {
    const body = readStringField(error, 'responseBody') ?? readStringField(readField(error, 'cause'), 'responseBody');
    if (!body) return undefined;
    try {
        const parsed: unknown = JSON.parse(body);
        const detail = readField(parsed, 'error');
        return readStringField(readField(detail, 'metadata'), 'raw') ?? readStringField(detail, 'message') ?? undefined;
    } catch {
        return body.slice(0, 200);
    }
}

function readField(value: unknown, key: string): unknown {
    return typeof value === 'object' && value !== null && key in value ? Reflect.get(value, key) : undefined;
}

function readStringField(value: unknown, key: string): string | undefined {
    const field = readField(value, key);
    return typeof field === 'string' && field ? field : undefined;
}

/** Turns whatever the SDK or fetch threw into a message the user can act on. */
export function describeError(error: unknown, provider: Provider): string {
    const label = PROVIDER_LABEL[provider];
    const status = readStatus(error) ?? readStatus(readField(error, 'cause'));
    const providerMessage = readProviderMessage(error);
    const raw = providerMessage ?? messageOf(error);
    if (isAbort(error)) return 'Simulation stopped.';
    if (status === 401 || RE.apiKey.test(raw)) return `${label} rejected the API key (401). Check the key and try again.`;
    if (status === 404 || RE.notFound.test(raw)) return `${label} model not found (404). Pick another model.`;
    // A 429 is either an empty account or a busy model; they need different advice.
    if (RE.credits.test(raw)) return `${label}: the account has no credits left. Add credits with the provider, or switch to the built-in engine or OpenRouter's free models.`;
    if (status === 429 || RE.rateLimit.test(raw)) {
        const advice = provider === 'openrouter' ? 'free models are shared; wait a moment or pick another model.' : 'wait a moment and try again.';
        return `${label} is rate limiting requests (429): ${advice}`;
    }
    if (status === 408 || /timed? ?out|timeout/i.test(raw)) return `${label} took too long to answer. A smaller or less busy model is faster.`;
    if (status === undefined && RE.cors.test(raw)) {
        return `Could not reach ${label} from the browser: a CORS block or network error. OpenAI needs a CORS-proxy base URL; OpenRouter and Anthropic work directly. (${raw})`;
    }
    if (status && status >= 500) return `${label} server error (${status}): ${providerMessage ?? 'try again shortly'}.`;
    return `${label}: ${raw || 'request failed'}.`;
}

function readStatus(error: unknown): number | undefined {
    if (typeof error === 'object' && error !== null && 'statusCode' in error) {
        const { statusCode } = error;
        if (typeof statusCode === 'number') return statusCode;
    }
    return undefined;
}

/** Longest message shown to the user; provider bodies can be huge. */
const MAX_MESSAGE_LENGTH = 300;

/** Masks every configured key inside a message, so a misbehaving endpoint cannot echo it. */
export function redactKeys(message: string, keys: readonly string[]): string {
    let redacted = message;
    for (const key of keys) {
        const trimmed = key.trim();
        if (trimmed.length >= 8) redacted = redacted.split(trimmed).join('***');
    }
    return redacted.length > MAX_MESSAGE_LENGTH ? `${redacted.slice(0, MAX_MESSAGE_LENGTH - 1)}…` : redacted;
}

/** Caps on free-text inputs that reach a model, enforced in the UI and in the prompts. */
export const INPUT_LIMITS = { seed: 6000, question: 300, headline: 200, interview: 500 } as const;

function isAbort(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'name' in error && error.name === 'AbortError';
}
