/**
 * A minimal MCP client for remote servers over Streamable HTTP, enough for the
 * swarm: initialize, list tools, call a tool. Requests are JSON-RPC POSTs; a
 * server may answer with JSON or with a server-sent-event stream, and may hand
 * out a session id that later requests carry. The server must allow browser
 * calls (CORS); DeepWiki and GitMCP do.
 */
import { isSafeBaseURL } from '@/features/llm/model-catalogue';
import { truncate } from './web-tools';

const PROTOCOL_VERSION = '2025-06-18';
const REQUEST_TIMEOUT_MS = 30_000;
/** tools/list pages followed at most: a server with hundreds of tools would drown a small model anyway. */
const MAX_TOOL_PAGES = 3;
const SESSION_HEADER = 'mcp-session-id';

/** A tool a server offers, as it describes itself. */
export interface McpToolInfo {
    readonly name: string;
    readonly description: string;
    /** The tool's JSON Schema for its arguments (untrusted: from the server). */
    readonly inputSchema: Record<string, unknown>;
}

/** A live connection: the server's tools and a way to call them. */
export interface McpConnection {
    readonly url: string;
    readonly serverName: string;
    readonly tools: readonly McpToolInfo[];
    /** Calls a tool and returns its text output (an error reads as text too, so a model can react to it). */
    readonly callTool: (name: string, input: unknown, signal?: AbortSignal) => Promise<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

/** The JSON-RPC message answering `id`, read from a JSON body or an event stream. */
async function readReply(response: Response, id: number): Promise<Record<string, unknown>> {
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('text/event-stream')) {
        const body: unknown = await response.json();
        if (isRecord(body) && body.id === id) return body;
        throw new Error('The MCP server sent an unexpected reply.');
    }
    if (!response.body) throw new Error('The MCP server sent an empty stream.');
    // Read the stream only until our answer arrives: a server may keep it open for notifications.
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffered = '';
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (value) buffered += value;
            const lines = buffered.split('\n');
            buffered = done ? '' : (lines.pop() ?? '');
            for (const line of lines) {
                if (!line.startsWith('data:')) continue;
                const message: unknown = JSON.parse(line.slice('data:'.length));
                if (isRecord(message) && message.id === id) return message;
            }
            if (done) throw new Error('The MCP server closed the stream without answering.');
        }
    } finally {
        void reader.cancel().catch(() => undefined);
    }
}

function toToolInfo(value: unknown): McpToolInfo[] {
    if (!isRecord(value) || typeof value.name !== 'string') return [];
    return [{
        name: value.name,
        description: typeof value.description === 'string' ? value.description : '',
        inputSchema: isRecord(value.inputSchema) ? value.inputSchema : { type: 'object', properties: {} },
    }];
}

/** The text of a tools/call result: text parts joined, anything else named. */
function toolOutputText(result: unknown): string {
    if (!isRecord(result) || !Array.isArray(result.content)) return '';
    const text = result.content.map((part: unknown) => (isRecord(part) && typeof part.text === 'string' ? part.text : `[${isRecord(part) && typeof part.type === 'string' ? part.type : 'content'}]`)).join('\n');
    return result.isError === true ? `The tool reported an error: ${text}` : text;
}

/**
 * Connects to a remote MCP server and lists its tools. `authorization` (an
 * optional `Bearer …` value) travels on every request and is kept only inside
 * the returned connection.
 */
export async function connectMcp(url: string, authorization = '', signal?: AbortSignal): Promise<McpConnection> {
    if (!isSafeBaseURL(url)) throw new Error('An MCP server address must use https (http is allowed for localhost only).');
    let sessionId = '';
    let nextId = 1;
    const headers = (): Record<string, string> => ({
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'mcp-protocol-version': PROTOCOL_VERSION,
        ...(sessionId ? { [SESSION_HEADER]: sessionId } : {}),
        ...(authorization.trim() ? { Authorization: authorization.trim() } : {}),
    });
    const timed = (outer?: AbortSignal) => (outer ? AbortSignal.any([outer, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]) : AbortSignal.timeout(REQUEST_TIMEOUT_MS));

    const request = async(method: string, params: Record<string, unknown>, outer?: AbortSignal): Promise<unknown> => {
        const id = nextId++;
        const response = await fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify({ jsonrpc: '2.0', id, method, params }), signal: timed(outer) });
        if (!response.ok) throw new Error(`The MCP server answered ${response.status} to ${method}.`);
        sessionId = response.headers.get(SESSION_HEADER) ?? sessionId;
        const reply = await readReply(response, id);
        if (isRecord(reply.error)) throw new Error(`MCP ${method} failed: ${typeof reply.error.message === 'string' ? reply.error.message : 'unknown error'}`);
        return reply.result;
    };

    const initialized = await request('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'foresight', version: '1.0.0' }}, signal);
    const serverInfo = isRecord(initialized) && isRecord(initialized.serverInfo) ? initialized.serverInfo : {};
    const serverName = typeof serverInfo.name === 'string' ? serverInfo.name : new URL(url).hostname;
    // A notification has no id and no answer to wait for.
    await fetch(url, { method: 'POST', headers: headers(), body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }), signal: timed(signal) });

    const tools: McpToolInfo[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < MAX_TOOL_PAGES; page++) {
        const listed = await request('tools/list', cursor ? { cursor } : {}, signal);
        if (!isRecord(listed) || !Array.isArray(listed.tools)) break;
        tools.push(...listed.tools.flatMap(toToolInfo));
        cursor = typeof listed.nextCursor === 'string' ? listed.nextCursor : undefined;
        if (!cursor) break;
    }

    return {
        url,
        serverName,
        tools,
        callTool: async(name, input, outer) => truncate(toolOutputText(await request('tools/call', { name, arguments: isRecord(input) ? input : {}}, outer))),
    };
}
