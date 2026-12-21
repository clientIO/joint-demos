import { describeError, redactKeys } from '@/features/llm/models';
import type { McpConnection } from '@/features/tools/mcp-client';
import { WEB_SEARCH_SERVER, getConnection } from '@/features/tools/mcp-registry';
import type { ToolOptions } from '@/features/tools/swarm-tools';
import { monitorActions, type MonitorLevel } from '@/store/monitor-slice';
import type { Provider, SettingsState } from '@/store/settings-slice';
import { simulationActions } from '@/store/simulation-slice';
import { store } from '@/store/store';
import { offlineEngine } from './offline-engine';
import type { SimulationEngine } from './types';
import { messageOf } from '@/features/errors';

/**
 * Builds the engine a run, an interview or a merge uses, from the current
 * settings: the built-in engine, or a language model with its fallbacks, its
 * tools and its events wired to the monitor.
 */

/**
 * How many calls one step may run at once. Free OpenRouter keys are capped per
 * minute and per day by request count, so they split work less.
 */
const PARALLEL_CALLS: Readonly<Record<Provider, number>> = { offline: 1, openrouter: 2, anthropic: 3, openai: 3 };

/**
 * The AI SDK (and zod) load only when a model provider is chosen, so the
 * built-in engine never pays for them.
 */
export async function resolveEngine(isCurrent: () => boolean = () => true): Promise<SimulationEngine> {
    const { settings } = store.getState();
    if (settings.provider === 'offline') return offlineEngine;
    const [{ createModels }, { createLlmEngine }, { buildToolKit, hasTools }] = await Promise.all([
        import('@/features/llm/provider'),
        import('@/features/engine/llm-engine'),
        import('@/features/tools/swarm-tools'),
    ]);
    const models = createModels(settings);
    if (models.length === 0) return offlineEngine;
    // A stopped run's calls settle after the next run started: their events must not touch its monitor.
    const logIfCurrent = (level: MonitorLevel) => (text: string) => {
        if (isCurrent()) store.dispatch(monitorActions.logged({ level, text }));
    };
    const toolOptions = await connectTools(settings, logIfCurrent('warn'));
    return createLlmEngine(models, {
        info: logIfCurrent('info'),
        warn: logIfCurrent('warn'),
        modelCall: (label, modelId) => {
            if (!isCurrent()) return;
            store.dispatch(monitorActions.logged({ level: 'model', text: `${label}: asking ${modelId}` }));
            store.dispatch(monitorActions.stepStarted(`${label} · ${modelId}`));
            store.dispatch(simulationActions.noticed(`${label}: waiting for ${modelId}`));
        },
        modelDone: (label, modelId, ms, tokens, outcome) => {
            if (!isCurrent()) return;
            if (outcome === 'answered') store.dispatch(monitorActions.logged({ level: 'ok', text: `${label}: ${modelId} answered in ${(ms / 1000).toFixed(1)} s${tokens ? ` · ${tokens.toLocaleString()} tokens` : ''}` }));
            store.dispatch(monitorActions.stepEnded(outcome === 'answered' ? tokens : 0));
        },
    }, { parallelism: PARALLEL_CALLS[settings.provider], minRelations: settings.minRelations, minEntities: settings.minEntities, createToolKit: hasTools(toolOptions) ? () => buildToolKit(toolOptions, logIfCurrent('info')) : undefined });
}

/**
 * Opens the MCP connections the run may use: the built-in web search and every
 * enabled custom server. A server that cannot be reached is reported and left
 * out; the run goes on with the tools that work.
 */
async function connectTools(settings: SettingsState, warn: (text: string) => void): Promise<ToolOptions> {
    const connect = async(id: string, name: string): Promise<McpConnection | null> => {
        try {
            return await getConnection(id);
        } catch (error) {
            warn(`${name} is unavailable: ${messageOf(error)}`);
            return null;
        }
    };
    const enabledServers = settings.mcpServers.filter((server) => server.isEnabled);
    const [webSearch, ...servers] = await Promise.all([
        settings.tools.webSearch ? connect(WEB_SEARCH_SERVER.id, 'Web search') : Promise.resolve(null),
        ...enabledServers.map((server) => connect(server.id, server.name)),
    ]);
    return { fetch: settings.tools.fetch, wikipedia: settings.tools.wikipedia, webSearch, mcpServers: servers.filter((server) => server !== null) };
}

/** Provider-aware, key-redacted message for anything a run or an interview throws. */
export function describeFailure(error: unknown): string {
    const { provider, keys } = store.getState().settings;
    return redactKeys(describeError(error, provider), Object.values(keys));
}
