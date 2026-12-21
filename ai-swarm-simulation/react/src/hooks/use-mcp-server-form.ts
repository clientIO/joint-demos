import { useState } from 'react';
import { messageOf } from '@/features/errors';
import { configureServer, forgetServer, getConnection } from '@/features/tools/mcp-registry';
import { isSafeBaseURL } from '@/features/url-safety';
import { settingsActions, type McpServerSettings } from '@/store/settings-slice';
import { useAppDispatch, useAppSelector } from '@/store/store';

/** Public servers that allow browser calls and need no key: one click to try MCP. */
export const MCP_PRESETS: readonly { readonly name: string; readonly url: string; readonly hint: string }[] = [
    { name: 'DeepWiki', url: 'https://mcp.deepwiki.com/mcp', hint: 'Ask about any GitHub repository' },
    { name: 'GitMCP docs', url: 'https://gitmcp.io/docs', hint: 'Documentation of open-source projects' },
];

/** Connects a configured server and records the outcome for the UI. */
async function connectAndRecord(server: McpServerSettings, dispatch: ReturnType<typeof useAppDispatch>): Promise<void> {
    dispatch(settingsActions.mcpServerSaved({ ...server, status: 'connecting', error: '' }));
    try {
        const connection = await getConnection(server.id);
        dispatch(settingsActions.mcpServerSaved({ ...server, name: server.name || connection.serverName, status: 'ready', isEnabled: true, toolNames: connection.tools.map((tool) => tool.name), error: '' }));
    } catch (error) {
        dispatch(settingsActions.mcpServerSaved({ ...server, status: 'error', isEnabled: false, toolNames: [], error: messageOf(error) }));
    }
}

/** A token typed bare becomes a Bearer header; one typed with its scheme ("Basic …") is kept. */
function authorizationOf(token: string): string {
    const value = token.trim();
    if (!value) return '';
    return /^\w+\s/.test(value) ? value : `Bearer ${value}`;
}

/**
 * The MCP server form: its fields, adding a server (checked for https and
 * duplicates, then connected), reconnecting one that failed, and removing one.
 */
export function useMcpServerForm() {
    const dispatch = useAppDispatch();
    const servers = useAppSelector((state) => state.settings.mcpServers);
    const [name, setName] = useState('');
    const [url, setUrl] = useState('');
    const [token, setToken] = useState('');
    const [problem, setProblem] = useState('');

    const add = () => {
        const address = url.trim();
        if (!isSafeBaseURL(address)) {
            setProblem('Use an https address (http is allowed for localhost only).');
            return;
        }
        if (servers.some((server) => server.url === address)) {
            setProblem('That server is already in the list.');
            return;
        }
        const id = `mcp-${crypto.randomUUID()}`;
        configureServer(id, address, authorizationOf(token));
        void connectAndRecord({ id, name: name.trim(), url: address, isEnabled: false, status: 'connecting', toolNames: [], error: '' }, dispatch);
        setName('');
        setUrl('');
        setToken('');
        setProblem('');
    };

    return {
        name, setName, url, setUrl, token, setToken, problem, add,
        reconnect: (server: McpServerSettings) => void connectAndRecord(server, dispatch),
        remove: (id: string) => {
            forgetServer(id);
            dispatch(settingsActions.mcpServerRemoved(id));
        },
    };
}
