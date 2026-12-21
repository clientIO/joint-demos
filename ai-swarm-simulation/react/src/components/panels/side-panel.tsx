import { useState } from 'react';
import { useCells, useSelection, type CellId } from '@joint/react-plus';
import type { Agent, SwarmCell } from '@/features/model';
import { useAppSelector } from '@/store/store';
import { SimulationMonitor } from '@/components/monitor/simulation-monitor';
import { CastPanel } from './cast-panel';
import { EntityInspector } from './entity-inspector';
import { SelectionList } from './selection-list';
import { FeedPanel } from './feed-panel';
import { ReportPanel } from './report-panel';

type Tab = 'feed' | 'cast' | 'report';
const TABS: readonly { readonly id: Tab; readonly label: string }[] = [
    { id: 'feed', label: 'Feed' },
    { id: 'cast', label: 'Cast' },
    { id: 'report', label: 'Forecast' },
];

interface SidePanelProps {
    readonly onInterview: (agent: Agent, question: string) => Promise<string>;
    readonly onSurvey: (question: string) => Promise<void>;
}

/** Right column: the social feed, the cast and the forecast; a selected node opens its dossier, a multi-selection its list. */
export function SidePanel({ onInterview, onSurvey }: SidePanelProps) {
    const [tab, setTab] = useState<Tab>('feed');
    const { collection, selectCells } = useSelection();
    const selectedId = useCells<SwarmCell, CellId | undefined>(collection, (cells) => (cells.length === 1 ? cells[0].id : undefined));
    const isMultiSelection = useCells<SwarmCell, boolean>(collection, (cells) => cells.filter((cell) => cell.type === 'element').length > 1);
    const latestForecastId = useAppSelector((state) => state.simulation.forecasts[0]?.id);
    const postCount = useAppSelector((state) => state.simulation.posts.length);

    // Jump to the forecasts the moment a new one lands: state derived during render, no effect.
    const [seenForecastId, setSeenForecastId] = useState(latestForecastId);
    if (latestForecastId !== seenForecastId) {
        setSeenForecastId(latestForecastId);
        if (latestForecastId !== undefined) setTab('report');
    }

    return (
        <aside className="flex h-full w-full flex-col border-l border-line bg-surface" aria-label="Simulation output">
            {selectedId !== undefined ? (
                <EntityInspector entityId={selectedId} onBack={() => selectCells([])} onInterview={onInterview} />
            ) : isMultiSelection ? (
                <SelectionList />
            ) : (
                <>
                    <div
                        className="flex gap-1 border-b border-line px-2 pt-2"
                        role="tablist"
                        aria-label="Output"
                        onKeyDown={(event) => {
                            // Roving tabs: arrows move between them, Tab leaves the list.
                            const index = TABS.findIndex((item) => item.id === tab);
                            if (event.key === 'ArrowRight') setTab(TABS[(index + 1) % TABS.length].id);
                            else if (event.key === 'ArrowLeft') setTab(TABS[(index - 1 + TABS.length) % TABS.length].id);
                            else return;
                            event.preventDefault();
                            const next = event.currentTarget.querySelector<HTMLButtonElement>('[aria-selected="true"]');
                            next?.focus();
                        }}
                    >
                        {TABS.map((item) => {
                            const isActive = tab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    tabIndex={isActive ? 0 : -1}
                                    aria-selected={isActive}
                                    aria-controls={isActive ? `panel-${item.id}` : undefined}
                                    className={`pressable relative rounded-md px-3 pt-1.5 pb-2.5 text-[13px] font-medium max-lg:min-h-11 ${isActive ? 'text-ink' : 'text-muted hover:text-ink-2'}`}
                                    onClick={() => setTab(item.id)}
                                >
                                    {item.label}
                                    {item.id === 'feed' && postCount > 0 ? <span className="ml-1.5 text-[11px] tabular-nums text-muted">{postCount}</span> : null}
                                    {item.id === 'report' && latestForecastId !== undefined && !isActive ? <span className="ml-1.5 inline-block size-1.5 rounded-full bg-accent align-middle" aria-hidden="true" /> : null}
                                    {isActive ? <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-ink" aria-hidden="true" /> : null}
                                </button>
                            );
                        })}
                    </div>
                    <div id={`panel-${tab}`} role="tabpanel" className="min-h-0 flex-1 overflow-y-auto pb-6">
                        {tab === 'feed' ? <FeedPanel /> : tab === 'cast' ? <CastPanel onSurvey={onSurvey} /> : <ReportPanel />}
                    </div>
                </>
            )}
            <SimulationMonitor />
        </aside>
    );
}
