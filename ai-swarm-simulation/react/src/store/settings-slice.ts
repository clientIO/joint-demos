import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { DEFAULT_MIN_ENTITIES, DEFAULT_MIN_RELATIONS } from '@/features/engine/connections';

/**
 * Where the language model runs. `offline` is a deterministic built-in engine
 * (no network, no key); the rest call the provider straight from the browser.
 * Keys live only in this tab's memory — never persisted.
 */
export type Provider = 'offline' | 'openrouter' | 'anthropic' | 'openai';

/** The built-in tools the swarm can use when a language model drives it. */
export interface BuiltInTools {
    /** Open links (in the story, in added information) through Jina Reader. */
    readonly fetch: boolean;
    /** Search the web through Exa's keyless MCP server. */
    readonly webSearch: boolean;
    readonly wikipedia: boolean;
}

export type BuiltInTool = keyof BuiltInTools;

/** A custom MCP server as the UI shows it; its address token lives in `features/tools/mcp-registry`. */
export interface McpServerSettings {
    readonly id: string;
    readonly name: string;
    readonly url: string;
    readonly isEnabled: boolean;
    readonly status: 'connecting' | 'ready' | 'error';
    readonly toolNames: readonly string[];
    readonly error: string;
}

export interface SettingsState {
    readonly provider: Provider;
    readonly model: string;
    readonly keys: Readonly<Record<Exclude<Provider, 'offline'>, string>>;
    /** Optional OpenAI-compatible base URL (CORS proxy, Groq, a local server…). */
    readonly openaiBaseURL: string;
    /** Free OpenRouter model ids in preference order, fetched live; a run fails over along this list. */
    readonly openrouterCatalogue: readonly string[];
    readonly tools: BuiltInTools;
    readonly mcpServers: readonly McpServerSettings[];
    /** Ties a new world gets at least: the model is asked for them, a sparser answer is topped up from the story. */
    readonly minRelations: number;
    /** Nodes a new world gets at least: further actors from the story, then members of the public it implies. */
    readonly minEntities: number;
}

const initialState: SettingsState = {
    provider: 'offline',
    model: '',
    keys: { openrouter: '', anthropic: '', openai: '' },
    openaiBaseURL: '',
    openrouterCatalogue: [],
    tools: { fetch: false, webSearch: false, wikipedia: false },
    mcpServers: [],
    minRelations: DEFAULT_MIN_RELATIONS,
    minEntities: DEFAULT_MIN_ENTITIES,
};

export const settingsSlice = createSlice({
    name: 'settings',
    initialState,
    reducers: {
        providerChanged(state, { payload }: PayloadAction<{ provider: Provider; model: string }>) {
            state.provider = payload.provider;
            state.model = payload.model;
        },
        modelChanged(state, { payload }: PayloadAction<string>) {
            state.model = payload;
        },
        keyChanged(state, { payload }: PayloadAction<{ provider: Exclude<Provider, 'offline'>; key: string }>) {
            state.keys[payload.provider] = payload.key;
        },
        openaiBaseURLChanged(state, { payload }: PayloadAction<string>) {
            state.openaiBaseURL = payload;
        },
        catalogueLoaded(state, { payload }: PayloadAction<readonly string[]>) {
            return { ...state, openrouterCatalogue: payload };
        },
        minEntitiesChanged(state, { payload }: PayloadAction<number>) {
            state.minEntities = payload;
        },
        minRelationsChanged(state, { payload }: PayloadAction<number>) {
            state.minRelations = payload;
        },
        toolToggled(state, { payload }: PayloadAction<BuiltInTool>) {
            state.tools[payload] = !state.tools[payload];
        },
        mcpServerSaved(state, { payload }: PayloadAction<McpServerSettings>) {
            const index = state.mcpServers.findIndex((server) => server.id === payload.id);
            return { ...state, mcpServers: index === -1 ? [...state.mcpServers, payload] : state.mcpServers.map((server) => (server.id === payload.id ? payload : server)) };
        },
        mcpServerToggled(state, { payload }: PayloadAction<string>) {
            return { ...state, mcpServers: state.mcpServers.map((server) => (server.id === payload ? { ...server, isEnabled: !server.isEnabled } : server)) };
        },
        mcpServerRemoved(state, { payload }: PayloadAction<string>) {
            return { ...state, mcpServers: state.mcpServers.filter((server) => server.id !== payload) };
        },
    },
});

export const settingsActions = settingsSlice.actions;
