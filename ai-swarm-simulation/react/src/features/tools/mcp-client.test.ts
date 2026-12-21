import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectMcp } from './mcp-client';

afterEach(() => {
    vi.unstubAllGlobals();
});

interface Sent {
    readonly method: string;
    readonly session: string | null;
    readonly authorization: string | null;
}

/** A fake Streamable HTTP server: answers initialize with a session id over SSE, the rest as JSON. */
function fakeServer(options: { readonly failCall?: boolean } = {}) {
    const sent: Sent[] = [];
    const fake = (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const headers = new Headers(init?.headers);
        const body: { id?: number; method: string; params?: { name?: string } } = JSON.parse(String(init?.body));
        sent.push({ method: body.method, session: headers.get('mcp-session-id'), authorization: headers.get('Authorization') });
        if (body.method === 'initialize') {
            const event = `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { serverInfo: { name: 'test-server' }}})}\n\n`;
            return Promise.resolve(new Response(event, { headers: { 'content-type': 'text/event-stream', 'mcp-session-id': 'session-1' }}));
        }
        if (body.method === 'notifications/initialized') return Promise.resolve(new Response(null, { status: 202 }));
        if (body.method === 'tools/list') return Promise.resolve(Response.json({ jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'lookup', description: 'Looks up', inputSchema: { type: 'object', properties: { q: { type: 'string' }}}}, { nope: true }] }}));
        if (options.failCall) return Promise.resolve(Response.json({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: 'boom' }}));
        return Promise.resolve(Response.json({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: `answer for ${body.params?.name}` }, { type: 'image' }] }}));
    };
    return { fake, sent };
}

describe('connectMcp', () => {
    it('initialises, keeps the session, lists valid tools and calls one', async() => {
        const { fake, sent } = fakeServer();
        vi.stubGlobal('fetch', fake);
        const connection = await connectMcp('https://mcp.example/mcp', 'Bearer secret');
        expect(connection.serverName).toBe('test-server');
        expect(connection.tools.map((tool) => tool.name)).toEqual(['lookup']);
        expect(await connection.callTool('lookup', { q: 'x' })).toBe('answer for lookup\n[image]');
        expect(sent.map((request) => request.method)).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'tools/call']);
        // The session id from initialize travels on every later request, and so does the token.
        expect(sent.slice(1).every((request) => request.session === 'session-1' && request.authorization === 'Bearer secret')).toBe(true);
    });

    it('surfaces a JSON-RPC error from a tool call', async() => {
        vi.stubGlobal('fetch', fakeServer({ failCall: true }).fake);
        const connection = await connectMcp('https://mcp.example/mcp');
        await expect(connection.callTool('lookup', {})).rejects.toThrow(/boom/);
    });

    it('refuses a plain-http remote server (the token would travel in the clear)', async() => {
        await expect(connectMcp('http://mcp.example/mcp')).rejects.toThrow(/https/);
    });
});
