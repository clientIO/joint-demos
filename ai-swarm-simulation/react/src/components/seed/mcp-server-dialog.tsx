import { useEffect, useId, useRef } from 'react';
import { Plug, RefreshCw, Trash2, X } from 'lucide-react';
import { MCP_PRESETS, useMcpServerForm } from '@/hooks/use-mcp-server-form';
import { useAppSelector } from '@/store/store';

interface McpServerDialogProps {
    readonly isOpen: boolean;
    readonly onClose: () => void;
}

/**
 * Adds and manages custom MCP servers (Streamable HTTP). A native modal
 * dialog: focus is trapped, Escape and the close button dismiss it. Addresses
 * and tokens live in this tab's memory only.
 */
export function McpServerDialog({ isOpen, onClose }: McpServerDialogProps) {
    const servers = useAppSelector((state) => state.settings.mcpServers);
    const dialogRef = useRef<HTMLDialogElement>(null);
    const urlRef = useRef<HTMLInputElement>(null);
    const { name, setName, url, setUrl, token, setToken, problem, add, reconnect, remove } = useMcpServerForm();
    const titleId = useId();

    // The dialog element owns modality (backdrop, focus trap, Escape); React only tells it when.
    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (isOpen && !dialog.open) {
            dialog.showModal();
            // Land on the address, not the close button (React's autoFocus runs at mount, while the dialog is closed).
            urlRef.current?.focus();
        }
        if (!isOpen && dialog.open) dialog.close();
    }, [isOpen]);


    const field = 'w-full rounded-md border border-line bg-paper px-2.5 py-1.5 text-[13px] text-ink outline-none focus-visible:border-line-strong max-lg:text-[16px]';
    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            className="m-auto w-[min(440px,calc(100vw-24px))] rounded-xl border border-line bg-surface p-0 text-ink shadow-float backdrop:bg-[oklch(0.12_0.02_250/0.62)] backdrop:backdrop-blur-[2px] open:animate-rise"
            onClose={onClose}
            onClick={(event) => {
                // A click on the backdrop lands on the dialog element itself.
                if (event.target === event.currentTarget) onClose();
            }}
        >
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
                <h2 id={titleId} className="flex items-center gap-2 text-[14px] font-semibold"><Plug className="size-4" aria-hidden="true" /> MCP servers</h2>
                <button type="button" className="pressable grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close" onClick={onClose}><X className="size-4" /></button>
            </div>
            <div className="flex max-h-[min(70dvh,560px)] flex-col gap-4 overflow-y-auto p-4">
                <p className="text-[12.5px] leading-relaxed text-muted">The swarm can call every tool a server offers while it researches and in interviews. Remote servers over Streamable HTTP that allow browser calls (CORS) work. Only add servers you trust; the address and token stay in this tab.</p>

                {servers.length > 0 ? (
                    <ul className="flex flex-col gap-2" aria-label="Your servers">
                        {servers.map((server) => (
                            <li key={server.id} className="rounded-lg border border-line p-2.5">
                                <div className="flex items-center gap-2">
                                    <span className={`size-2 shrink-0 rounded-full ${server.status === 'ready' ? 'bg-pass' : server.status === 'error' ? 'bg-accent' : 'animate-pulse bg-warn'}`} aria-hidden="true" />
                                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{server.name || new URL(server.url).hostname}</span>
                                    {server.status === 'error' ? (
                                        <button type="button" className="pressable grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label={`Reconnect ${server.name}`} onClick={() => reconnect(server)}><RefreshCw className="size-3.5" /></button>
                                    ) : null}
                                    <button type="button" className="pressable grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-accent-ink" aria-label={`Remove ${server.name}`} onClick={() => remove(server.id)}><Trash2 className="size-3.5" /></button>
                                </div>
                                <p className="mt-1 truncate text-[11.5px] text-muted" title={server.url}>{server.url}</p>
                                {server.status === 'ready' ? (
                                    <ul className="mt-2 flex flex-wrap gap-1" aria-label={`Tools of ${server.name}`}>
                                        {server.toolNames.map((toolName) => <li key={toolName} className="rounded-md bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-2">{toolName}</li>)}
                                    </ul>
                                ) : (
                                    <p className={`mt-1 text-[12px] leading-snug [overflow-wrap:anywhere] ${server.status === 'error' ? 'text-accent-ink' : 'text-muted'}`} role={server.status === 'error' ? 'alert' : 'status'}>
                                        {server.status === 'connecting' ? 'Connecting and listing tools…' : server.error}
                                    </p>
                                )}
                            </li>
                        ))}
                    </ul>
                ) : null}

                <form
                    className="flex flex-col gap-2.5 rounded-lg bg-surface-2 p-3"
                    onSubmit={(event) => {
                        event.preventDefault();
                        add();
                    }}
                >
                    <p className="text-[12.5px] font-medium">Add a server</p>
                    <div className="grid grid-cols-2 gap-1.5">
                        {MCP_PRESETS.map((preset) => {
                            const isPicked = url === preset.url;
                            return (
                                <button key={preset.url} type="button" aria-pressed={isPicked} className={`pressable flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors duration-150 ${isPicked ? 'border-ink-2 bg-surface' : 'border-line bg-surface/70 hover:border-line-strong'}`} onClick={() => {
                                    setName(preset.name);
                                    setUrl(preset.url);
                                }}>
                                    <span className="text-[12.5px] font-medium">{preset.name}</span>
                                    <span className="text-[11.5px] leading-snug text-muted">{preset.hint}</span>
                                </button>
                            );
                        })}
                    </div>
                    <label className="block">
                        <span className="mb-1 block text-[11.5px] font-medium text-muted">Name (optional)</span>
                        <input name="mcp-name" className={field} value={name} placeholder="Read from the server when empty" onChange={(event) => setName(event.target.value)} />
                    </label>
                    <label className="block">
                        <span className="mb-1 block text-[11.5px] font-medium text-muted">Server URL</span>
                        <input ref={urlRef} name="mcp-url" type="url" required className={field} value={url} placeholder="https://example.com/mcp" onChange={(event) => setUrl(event.target.value)} />
                    </label>
                    <label className="block">
                        <span className="mb-1 block text-[11.5px] font-medium text-muted">Token (optional, sent as Authorization)</span>
                        <input name="mcp-token" type="password" autoComplete="off" className={field} value={token} placeholder="Bearer token or full header value" onChange={(event) => setToken(event.target.value)} />
                    </label>
                    {problem ? <p role="alert" className="text-[12px] text-accent-ink">{problem}</p> : null}
                    <button type="submit" className="pressable mt-1 flex h-10 items-center justify-center gap-2 rounded-full bg-ink text-[13px] font-semibold text-paper hover:brightness-110 disabled:opacity-40" disabled={!url.trim()}>
                        <Plug className="size-3.5" aria-hidden="true" /> Connect
                    </button>
                </form>
            </div>
        </dialog>
    );
}
