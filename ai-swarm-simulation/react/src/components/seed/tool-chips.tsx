import { useRef, useState } from 'react';
import { BookOpen, Check, Globe, Plug, Plus, Search, type LucideIcon } from 'lucide-react';
import { settingsActions, type BuiltInTool } from '@/store/settings-slice';
import { useAppDispatch, useAppSelector } from '@/store/store';
import { McpServerDialog } from './mcp-server-dialog';

const BUILT_IN: readonly { readonly tool: BuiltInTool; readonly label: string; readonly icon: LucideIcon; readonly hint: string }[] = [
    { tool: 'fetch', label: 'Fetch pages', icon: Globe, hint: 'Open links in the story and in added information (through Jina Reader).' },
    { tool: 'webSearch', label: 'Web search', icon: Search, hint: 'Search the live web (through Exa’s public MCP server, no key needed).' },
    { tool: 'wikipedia', label: 'Wikipedia', icon: BookOpen, hint: 'Look up the people, places and events behind the story.' },
];

/** On reads as a quiet tinted pill with a check, so the tools never outshout the Run button. */
const chip = (isOn: boolean) => `pressable flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] transition-colors duration-150 max-lg:h-11 ${isOn ? 'border-ink-2 bg-surface-2 font-medium text-ink' : 'border-line bg-surface text-muted hover:border-line-strong hover:text-ink'}`;

/**
 * The tools the swarm may use, as toggles next to Run: the built-ins and any
 * custom MCP servers. With a language model, a researcher agent uses them
 * before the world is mapped, and interviewed agents may check facts with
 * them; "Fetch pages" also reads links pasted into "Add information".
 */
export function ToolChips() {
    const dispatch = useAppDispatch();
    const tools = useAppSelector((state) => state.settings.tools);
    const servers = useAppSelector((state) => state.settings.mcpServers);
    const isOffline = useAppSelector((state) => state.settings.provider === 'offline');
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const addServerRef = useRef<HTMLButtonElement>(null);
    const activeCount = BUILT_IN.filter(({ tool }) => tools[tool]).length + servers.filter((server) => server.isEnabled).length;

    return (
        <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-[11.5px] font-medium text-muted">Tools the swarm may use</legend>
            <ul className="flex flex-wrap gap-1.5">
                {BUILT_IN.map(({ tool, label, icon: Icon, hint }) => (
                    <li key={tool}>
                        <button type="button" aria-pressed={tools[tool]} title={hint} className={chip(tools[tool])} onClick={() => dispatch(settingsActions.toolToggled(tool))}>
                            {tools[tool] ? <Check className="size-3.5" aria-hidden="true" /> : <Icon className="size-3.5" aria-hidden="true" />} {label}
                        </button>
                    </li>
                ))}
                {servers.map((server) => (
                    <li key={server.id}>
                        <button
                            type="button"
                            aria-pressed={server.isEnabled}
                            disabled={server.status !== 'ready'}
                            title={server.status === 'error' ? server.error : `${server.toolNames.length} tools: ${server.toolNames.join(', ')}`}
                            className={`${chip(server.isEnabled)} disabled:opacity-60`}
                            onClick={() => dispatch(settingsActions.mcpServerToggled(server.id))}
                        >
                            {server.isEnabled ? <Check className="size-3.5" aria-hidden="true" /> : <Plug className="size-3.5" aria-hidden="true" />}
                            <span className="max-w-[10rem] truncate">{server.name || 'MCP server'}</span>
                            <span className="tabular-nums opacity-70">{server.status === 'connecting' ? '…' : server.status === 'error' ? '!' : server.toolNames.length}</span>
                        </button>
                    </li>
                ))}
                <li>
                    <button ref={addServerRef} type="button" className={`${chip(false)} border-dashed`} aria-haspopup="dialog" onClick={() => setIsDialogOpen(true)}>
                        <Plus className="size-3.5" aria-hidden="true" /> MCP server
                    </button>
                </li>
            </ul>
            <p className="text-[11.5px] leading-snug text-muted">
                {isOffline
                    ? 'Tools need a language model (Engine menu). Fetch pages still reads links in Add information.'
                    : activeCount > 0
                        ? 'Before mapping, a researcher agent grounds the story in real facts with these; interviewed agents may check facts too.'
                        : 'Off: the swarm reasons from your story alone.'}
            </p>
            <McpServerDialog
                isOpen={isDialogOpen}
                onClose={() => {
                    setIsDialogOpen(false);
                    // Back to the button that opened the dialog, not the top of the page.
                    addServerRef.current?.focus();
                }}
            />
        </fieldset>
    );
}
