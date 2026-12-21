import { connectMcp, type McpConnection } from './mcp-client';

/**
 * Live MCP connections for this tab. Redux keeps what the UI shows (name,
 * status, tool count); a server's address and token stay here, in memory
 * only, like the model keys. A connection is opened once and reused; a failed
 * one is forgotten so the next run tries again.
 */

/** The built-in web search: Exa's hosted MCP server answers without a key and allows browser calls. */
export const WEB_SEARCH_SERVER = { id: 'builtin-web-search', url: 'https://mcp.exa.ai/mcp', tools: ['web_search_exa'] } as const;

interface ServerConfig {
    readonly url: string;
    readonly authorization: string;
}

const configs = new Map<string, ServerConfig>([[WEB_SEARCH_SERVER.id, { url: WEB_SEARCH_SERVER.url, authorization: '' }]]);
const connections = new Map<string, Promise<McpConnection>>();

/** Remembers (or replaces) where a server lives and how to authenticate; drops any open connection to it. */
export function configureServer(id: string, url: string, authorization: string): void {
    configs.set(id, { url, authorization });
    connections.delete(id);
}

/** Forgets a server and its connection. */
export function forgetServer(id: string): void {
    configs.delete(id);
    connections.delete(id);
}

/** The server's connection, opened on first use. */
export function getConnection(id: string, signal?: AbortSignal): Promise<McpConnection> {
    const config = configs.get(id);
    if (!config) return Promise.reject(new Error('This MCP server is not configured in this tab any more: add it again.'));
    let pending = connections.get(id);
    if (!pending) {
        pending = connectMcp(config.url, config.authorization, signal).catch((error: unknown) => {
            connections.delete(id);
            throw error;
        });
        connections.set(id, pending);
    }
    return pending;
}
