import { useEffect, useId, useRef, useState } from 'react';
import { fetchModels, type ModelOption } from '@/features/llm/model-catalogue';
import { ChevronDown, Cpu } from 'lucide-react';
import { PROVIDER_LABEL, PROVIDER_MODELS, isProvider } from '@/features/llm/models';
import { isRunningPhase } from '@/features/model';
import { settingsActions, type Provider } from '@/store/settings-slice';
import { useAppDispatch, useAppSelector } from '@/store/store';

const PROVIDERS = Object.keys(PROVIDER_LABEL).filter(isProvider);
/** Wait for the key to stop changing before asking the provider for its models. */
const LIST_DEBOUNCE_MS = 500;

const KEY_PLACEHOLDER: Readonly<Record<Exclude<Provider, 'offline'>, string>> = { openrouter: 'sk-or-…', anthropic: 'sk-ant-…', openai: 'sk-…' };

const KEY_HINT: Readonly<Record<Exclude<Provider, 'offline'>, string>> = {
    openrouter: 'Free models cost nothing with a free account key; the newest paid models need credits.',
    anthropic: 'Called directly from the browser (demo only; production would proxy). Your key lists the models it can use.',
    openai: 'Called directly from the browser (demo only; production would proxy). Your key lists the models it can use; a base URL points it at any compatible server.',
};

/** The model's name without its vendor prefix ("Anthropic: Claude Haiku 5.5" → "Claude Haiku 5.5"): the provider is already shown beside it. */
function shortModelLabel(label: string): string {
    return label.replace(/^[^:]{1,24}:\s*/, '');
}

/** Models in menu order, bucketed by their section ('' = no section). */
function groupModels(models: readonly ModelOption[]): ReadonlyMap<string, readonly ModelOption[]> {
    const groups = new Map<string, ModelOption[]>();
    for (const option of models) {
        const group = option.group ?? '';
        groups.set(group, [...(groups.get(group) ?? []), option]);
    }
    return groups;
}

/**
 * Picks where the simulation thinks: the built-in engine or a language model
 * with a key kept in memory for this tab only. A small anchored panel, not a modal.
 */
export function EngineMenu() {
    const dispatch = useAppDispatch();
    const settings = useAppSelector((state) => state.settings);
    const { provider, model, keys, openaiBaseURL } = settings;
    const isRunning = useAppSelector((state) => isRunningPhase(state.simulation.phase));
    const [isOpen, setIsOpen] = useState(false);
    const [liveModels, setLiveModels] = useState<{ readonly source: string; readonly models: readonly ModelOption[] } | null>(null);
    const [probe, setProbe] = useState<{ readonly state: 'idle' | 'running' | 'ok' | 'failed'; readonly text: string }>({ state: 'idle', text: '' });
    const panelId = useId();

    const testModel = async() => {
        setProbe({ state: 'running', text: 'Asking the model for one word…' });
        try {
            const { probeModel } = await import('@/features/llm/provider');
            const ms = await probeModel(settings);
            setProbe({ state: 'ok', text: `Works: answered structured JSON in ${(ms / 1000).toFixed(1)} s.` });
        } catch (error) {
            const { describeError, redactKeys } = await import('@/features/llm/models');
            setProbe({ state: 'failed', text: redactKeys(describeError(error, provider), Object.values(keys)) });
        }
    };

    // Model lists are live: OpenRouter's catalogue is public, Anthropic and OpenAI list what the key can use.
    const apiKey = provider === 'offline' ? '' : keys[provider];
    const listSource = `${provider}|${apiKey}|${openaiBaseURL}`;
    useEffect(() => {
        if (provider === 'offline') return;
        let isCurrent = true;
        const timer = setTimeout(() => {
            void fetchModels(provider, apiKey, openaiBaseURL).then((models) => {
                if (!isCurrent || !models) return;
                setLiveModels({ source: listSource, models });
                // A model the key cannot use (or from the defaults) moves onto the first one offered.
                if (!models.some((option) => option.id === model)) dispatch(settingsActions.modelChanged(models[0].id));
                if (provider === 'openrouter') {
                    dispatch(settingsActions.catalogueLoaded(models.filter((option) => option.group === 'Free').map((option) => option.id)));
                }
            });
        }, provider === 'openrouter' ? 0 : LIST_DEBOUNCE_MS);
        return () => {
            isCurrent = false;
            clearTimeout(timer);
        };
    }, [provider, apiKey, openaiBaseURL, listSource, model, dispatch]);
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!isOpen) return;
        const onPointerDown = (event: PointerEvent) => {
            if (!rootRef.current?.contains(event.target instanceof Node ? event.target : null)) setIsOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [isOpen]);

    const models = liveModels?.source === listSource ? liveModels.models : PROVIDER_MODELS[provider];
    const currentModel = models.find((option) => option.id === model) ?? models[0];
    const groups = groupModels(models);
    const isConnected = provider === 'offline' || keys[provider].trim() !== '';
    const field = 'w-full rounded-md border border-line bg-paper px-2.5 py-1.5 text-[13px] text-ink outline-none focus-visible:border-line-strong';

    return (
        <div ref={rootRef} className="relative">
            <button
                type="button"
                className="pressable flex h-11 min-w-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-surface px-2 text-[12.5px] text-ink-2 hover:border-line-strong hover:text-ink sm:h-9 sm:pr-2.5"
                aria-expanded={isOpen}
                aria-controls={panelId}
                aria-label={`Engine: ${PROVIDER_LABEL[provider]}`}
                onClick={() => setIsOpen((open) => !open)}
            >
                <Cpu className="size-3.5" aria-hidden="true" />
                <span className="hidden font-medium sm:inline">{PROVIDER_LABEL[provider]}</span>
                {provider !== 'offline' ? <span className="hidden max-w-[13rem] truncate whitespace-nowrap text-muted md:inline" title={currentModel.label}>· {shortModelLabel(currentModel.label)}</span> : null}
                <span className={`size-1.5 rounded-full ${isConnected ? 'bg-pass' : 'bg-warn'}`} aria-label={isConnected ? 'Ready' : 'Key missing'} />
                <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
            </button>
            {isOpen ? (
                <div id={panelId} className="fixed inset-x-3 top-14 z-30 max-h-[calc(100dvh-72px)] overflow-y-auto rounded-lg sm:absolute sm:inset-x-auto sm:top-12 sm:right-0 sm:max-h-none sm:w-[320px] sm:overflow-visible rounded-lg border border-line bg-surface p-3 shadow-float animate-rise" role="dialog" aria-label="Engine settings">
                    <label className="mb-2 block">
                        <span className="mb-1 block text-[11.5px] font-medium text-muted">Engine</span>
                        <select
                            id="engine-provider"
                            className={field}
                            value={provider}
                            disabled={isRunning}
                            onChange={(event) => {
                                const next = event.target.value;
                                if (isProvider(next)) dispatch(settingsActions.providerChanged({ provider: next, model: PROVIDER_MODELS[next][0].id }));
                            }}
                        >
                            {PROVIDERS.map((option) => <option key={option} value={option}>{PROVIDER_LABEL[option]}</option>)}
                        </select>
                    </label>
                    {provider === 'offline' ? (
                        <p className="text-[12px] leading-relaxed text-muted">Deterministic and free. Agents speak from the story itself and shift opinion with a simple model; the same story always gives the same run. It only reads capitalised names, so a language model maps a custom story far better.</p>
                    ) : (
                        <>
                            <label className="mb-2 block">
                                <span className="mb-1 block text-[11.5px] font-medium text-muted">Model</span>
                                <select id="engine-model" className={field} value={currentModel.id} disabled={isRunning} onChange={(event) => dispatch(settingsActions.modelChanged(event.target.value))}>
                                    {[...groups].map(([group, options]) => (group ? (
                                        <optgroup key={group} label={group}>
                                            {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                                        </optgroup>
                                    ) : options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)))}
                                </select>
                            </label>
                            <label className="mb-2 block">
                                <span className="mb-1 block text-[11.5px] font-medium text-muted">API key <span className="font-normal">(kept in memory only)</span></span>
                                <input
                                    id="engine-key"
                                    name="engine-key"
                                    className={field}
                                    type="password"
                                    autoComplete="off"
                                    spellCheck={false}
                                    placeholder={KEY_PLACEHOLDER[provider]}
                                    value={keys[provider]}
                                    onChange={(event) => dispatch(settingsActions.keyChanged({ provider, key: event.target.value }))}
                                />
                            </label>
                            {provider === 'openai' ? (
                                <label className="mb-2 block">
                                    <span className="mb-1 block text-[11.5px] font-medium text-muted">Base URL (optional)</span>
                                    <input id="engine-base-url" name="engine-base-url" className={field} type="url" placeholder="https://…/v1" value={openaiBaseURL} onChange={(event) => dispatch(settingsActions.openaiBaseURLChanged(event.target.value))} />
                                </label>
                            ) : null}
                            <p className="text-[12px] leading-relaxed text-muted">
                                {provider === 'openrouter' ? <><a className="underline underline-offset-2 hover:text-ink" href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer">Get a free key</a>. </> : null}
                                {KEY_HINT[provider]} Your story, the feed and your questions are sent to {PROVIDER_LABEL[provider]}.
                                {provider === 'openrouter' ? ' Free models are shared and often busy; a run races two at once and falls over to the next by itself.' : ''}
                            </p>
                            <div className="mt-2 flex min-w-0 flex-col items-start gap-2">
                                <button type="button" className="pressable shrink-0 rounded-full border border-line px-3 py-1 text-[12px] font-medium hover:border-line-strong disabled:opacity-50" disabled={probe.state === 'running' || !isConnected} onClick={() => void testModel()}>
                                    {probe.state === 'running' ? 'Testing…' : 'Test model'}
                                </button>
                                {/* Provider messages carry long URLs: let them break anywhere so the panel never overflows. */}
                                {probe.text ? <p role="status" className={`w-full text-[12px] leading-snug [overflow-wrap:anywhere] ${probe.state === 'failed' ? 'text-accent-ink' : probe.state === 'ok' ? 'text-pass' : 'text-muted'}`}>{probe.text}</p> : null}
                            </div>
                        </>
                    )}
                </div>
            ) : null}
        </div>
    );
}
