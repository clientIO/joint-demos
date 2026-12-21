import { dynamicTool, jsonSchema, tool, type JSONSchema7, type ToolSet } from 'ai';
import { z } from 'zod';
import type { Source } from '@/features/model';
import type { McpConnection } from './mcp-client';
import { WEB_SEARCH_SERVER } from './mcp-registry';
import { readPage, searchWikipedia } from './web-tools';
import { sourcesIn } from './sources';
import { messageOf } from '@/features/errors';

/** What the swarm may use on this run: the built-ins that are on, and the connected MCP servers. */
export interface ToolOptions {
    readonly fetch: boolean;
    readonly wikipedia: boolean;
    /** Exa's web search server, when web search is on and it connected. */
    readonly webSearch: McpConnection | null;
    readonly mcpServers: readonly McpConnection[];
}

/** The tools for one model call, and the sources they read (filled while the call runs). */
export interface ToolKit {
    readonly tools: ToolSet;
    readonly sources: Source[];
    /** One line naming the tools, for a prompt. */
    readonly summary: string;
    /** "server: tool, tool" for each MCP server the user added (not the built-ins), for a prompt to point at. */
    readonly userServers: readonly string[];
}

/** Tool names a provider accepts. */
const TOOL_NAME_UNSAFE = /[^a-zA-Z0-9_-]/g;
const MAX_TOOL_NAME = 64;

/** An MCP server's schema is untrusted JSON; any object stands for a JSON Schema (the provider validates it). */
function isJsonSchema(value: unknown): value is JSONSchema7 {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A provider-safe tool name; the prefix keeps two servers' same-named tools apart (none for the built-in search). */
function toolName(prefix: string, name: string): string {
    return (prefix ? `${prefix}_${name}` : name).replace(TOOL_NAME_UNSAFE, '_').slice(0, MAX_TOOL_NAME);
}

/** True when at least one tool is on. */
export function hasTools(options: ToolOptions): boolean {
    return options.fetch || options.wikipedia || options.webSearch !== null || options.mcpServers.some((server) => server.tools.length > 0);
}

/**
 * Builds the AI SDK tools for one call. Every tool reports to `log` (the
 * monitor), answers with text (a failure too, so the model can try something
 * else) and records what it read as a source.
 */
export function buildToolKit(options: ToolOptions, log: (text: string) => void): ToolKit {
    const sources: Source[] = [];
    const tools: ToolSet = {};
    const names: string[] = [];
    const toolFailureText = (what: string, error: unknown) => `Could not ${what}: ${messageOf(error)}`;

    if (options.fetch) {
        names.push('fetch_page');
        tools.fetch_page = tool({
            description: 'Read a public web page (an http or https link) as markdown. Use it for links in the story and for pages a search found.',
            inputSchema: z.object({ url: z.string().describe('The full http(s) address') }),
            execute: async({ url }, { abortSignal }) => {
                log(`Tool · fetch_page: ${url}`);
                try {
                    const page = await readPage(url, abortSignal);
                    sources.push({ title: page.title, url: page.url });
                    return `# ${page.title}\n${page.text}`;
                } catch (error) {
                    return toolFailureText(`read ${url}`, error);
                }
            },
        });
    }

    if (options.wikipedia) {
        names.push('search_wikipedia');
        tools.search_wikipedia = tool({
            description: 'Search English Wikipedia; returns the top articles with their opening sentences. Use it for background on real people, organisations, places and events.',
            inputSchema: z.object({ query: z.string().describe('A name or a short topic') }),
            execute: async({ query }, { abortSignal }) => {
                log(`Tool · search_wikipedia: ${query}`);
                try {
                    const articles = await searchWikipedia(query, abortSignal);
                    // The model reads all three; only the best match counts as a source (the others are often loosely related).
                    if (articles[0]) sources.push({ title: articles[0].title, url: articles[0].url });
                    return articles.length ? articles.map((article) => `## ${article.title}\n${article.url}\n${article.extract}`).join('\n\n') : `No Wikipedia article matches "${query}".`;
                } catch (error) {
                    return toolFailureText(`search Wikipedia for "${query}"`, error);
                }
            },
        });
    }

    const addServerTools = (connection: McpConnection, prefix: string, only?: readonly string[]) => {
        for (const info of connection.tools) {
            if (only && !only.includes(info.name)) continue;
            const name = toolName(prefix, info.name);
            names.push(name);
            tools[name] = dynamicTool({
                description: `${info.description || info.name} (from the ${connection.serverName} MCP server)`,
                inputSchema: jsonSchema(isJsonSchema(info.inputSchema) ? info.inputSchema : { type: 'object', properties: {}}),
                execute: async(input, { abortSignal }) => {
                    log(`Tool · ${connection.serverName} · ${info.name}`);
                    try {
                        const text = await connection.callTool(info.name, input, abortSignal);
                        sources.push(...sourcesIn(text));
                        return text;
                    } catch (error) {
                        return toolFailureText(`call ${info.name}`, error);
                    }
                },
            });
        }
    };
    if (options.webSearch) addServerTools(options.webSearch, '', WEB_SEARCH_SERVER.tools);
    options.mcpServers.forEach((connection, index) => addServerTools(connection, `mcp${index + 1}`));
    const userServers = options.mcpServers.map((connection, index) => `${connection.serverName}: ${connection.tools.map((info) => toolName(`mcp${index + 1}`, info.name)).join(', ')}`);

    return { tools, sources, summary: names.join(', '), userServers };
}
