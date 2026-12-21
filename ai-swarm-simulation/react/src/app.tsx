import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Provider } from 'react-redux';
import { Diagram, useCells, useSelection, type CellId, type IncrementalCellsChange, type InteractionsOptions } from '@joint/react-plus';
import type { EntityCell, RelationCell, SwarmCell } from '@/features/model';
import { SwarmCanvas } from '@/components/canvas/swarm-canvas';
import { SidePanel } from '@/components/panels/side-panel';
import { SeedPanel } from '@/components/seed/seed-panel';
import { TopBar } from '@/components/shell/top-bar';
import { useSimulationRun } from '@/hooks/use-simulation-run';
import { useTheme } from '@/hooks/use-theme';
import { applyDelta } from '@/store/cells-slice';
import { store, useAppSelector } from '@/store/store';

/**
 * Pan with the wheel and blank drags; clicks select. Keyboard shortcuts and
 * the region rubber-band are off: Delete must not remove entities mid-run, and
 * the circles are selected one at a time from the canvas or the cast list.
 */
const INTERACTIONS: InteractionsOptions = { keyboard: false, selectionRegion: false, wheelAction: 'pan' };

/** Side panels: slide-over sheets under 1024px, fixed columns above. */
const OVERLAY_PANEL = 'absolute inset-y-0 z-20 w-full sm:w-[360px] shadow-float transition-transform duration-300 ease-out lg:static lg:z-auto lg:w-[320px] lg:translate-x-0 lg:shadow-none';

const FOCUSABLE = ':is(button, [href], input, textarea, select, [tabindex]):not([disabled], [tabindex="-1"])';

const DESKTOP_QUERY = '(min-width: 1024px)';
const subscribeToDesktop = (onChange: () => void) => {
    const media = window.matchMedia(DESKTOP_QUERY);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
};
const isDesktopNow = () => window.matchMedia(DESKTOP_QUERY).matches;

/** True at and above the `lg` breakpoint, where the side panels are columns, not drawers. */
function useIsDesktop(): boolean {
    return useSyncExternalStore(subscribeToDesktop, isDesktopNow, isDesktopNow);
}

/** Forwards each graph commit's delta to Redux. Maps become arrays so the store stays serialisable. */
function forwardDelta(delta: IncrementalCellsChange<EntityCell, RelationCell>): void {
    store.dispatch(applyDelta({ added: [...delta.added.values()], changed: [...delta.changed.values()], removed: [...delta.removed] }));
}

/** Lives inside <Diagram> so the run hook and the panels can reach the graph and the selection. */
function Workspace() {
    const { theme, toggle } = useTheme();
    const { run, stop, reset, inject, interview, askQuestion, continueRounds, previewInformation, applyInformation, survey, restore, openWorldFile } = useSimulationRun();
    const isDesktop = useIsDesktop();
    // On a phone the story drawer opens first, so the first screen has something to do.
    const [isSeedOpen, setIsSeedOpen] = useState(() => !isDesktopNow());
    const [isPanelOpen, setIsPanelOpen] = useState(false);

    // When the forecast lands on a phone, bring the output drawer in (derived during render, no effect).
    const latestForecastId = useAppSelector((state) => state.simulation.forecasts[0]?.id);
    const [seenForecastId, setSeenForecastId] = useState(latestForecastId);
    if (latestForecastId !== seenForecastId) {
        setSeenForecastId(latestForecastId);
        // One drawer at a time on a phone: the forecast replaces the story panel.
        if (latestForecastId !== undefined && !isDesktop) {
            setIsPanelOpen(true);
            setIsSeedOpen(false);
        }
    }

    // Picking a node on a phone brings its dossier in (the panel shows the inspector while one node is selected).
    const { collection } = useSelection();
    const selectedId = useCells<SwarmCell, CellId | undefined>(collection, (cells) => (cells.length === 1 ? cells[0].id : undefined));
    const [seenSelectedId, setSeenSelectedId] = useState(selectedId);
    if (selectedId !== seenSelectedId) {
        setSeenSelectedId(selectedId);
        if (selectedId !== undefined && !isDesktop) {
            setIsPanelOpen(true);
            setIsSeedOpen(false);
        }
    }

    const isDrawerOpen = !isDesktop && (isSeedOpen || isPanelOpen);
    const seedDrawerRef = useRef<HTMLDivElement>(null);
    const panelDrawerRef = useRef<HTMLDivElement>(null);
    const openedDrawerRef = useRef(isPanelOpen ? 'panel' : isSeedOpen ? 'seed' : null);
    // A drawer that opens on a phone takes focus; the one open at first paint does not, so the page never starts inside a field.
    useEffect(() => {
        const opened = isPanelOpen ? 'panel' : isSeedOpen ? 'seed' : null;
        const previous = openedDrawerRef.current;
        openedDrawerRef.current = opened;
        if (isDesktop || opened === null || opened === previous) return;
        const drawer = opened === 'panel' ? panelDrawerRef.current : seedDrawerRef.current;
        drawer?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    }, [isSeedOpen, isPanelOpen, isDesktop]);
    useEffect(() => {
        if (!isDrawerOpen) return;
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            setIsSeedOpen(false);
            setIsPanelOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [isDrawerOpen]);

    return (
        <div className="flex h-full flex-col bg-paper text-ink">
            <TopBar
                theme={theme}
                onToggleTheme={toggle}
                onStop={stop}
                isSeedOpen={isSeedOpen}
                isPanelOpen={isPanelOpen}
                onToggleSeed={() => { setIsSeedOpen((open) => !open); setIsPanelOpen(false); }}
                onTogglePanel={() => { setIsPanelOpen((open) => !open); setIsSeedOpen(false); }}
            />
            <main className="relative flex min-h-0 flex-1 max-lg:overflow-clip">
                <div ref={seedDrawerRef} className={`${OVERLAY_PANEL} left-0 ${isSeedOpen ? 'translate-x-0' : '-translate-x-full'}`} inert={!isDesktop && !isSeedOpen}>
                    <SeedPanel
                        onRun={() => { run(); setIsSeedOpen(false); }}
                        onReset={reset}
                        onInject={inject}
                        onAskQuestion={askQuestion}
                        onContinue={continueRounds}
                        onPreviewInformation={previewInformation}
                        onApplyInformation={applyInformation}
                        onRestore={restore}
                        onOpenWorldFile={openWorldFile}
                    />
                </div>
                <SwarmCanvas />
                {isDrawerOpen ? (
                    <button type="button" className="absolute inset-0 z-10 bg-ink/30 lg:hidden" aria-label="Close panel" onClick={() => { setIsSeedOpen(false); setIsPanelOpen(false); }} />
                ) : null}
                <div ref={panelDrawerRef} className={`${OVERLAY_PANEL} right-0 lg:w-[360px] ${isPanelOpen ? 'translate-x-0' : 'translate-x-full'}`} inert={!isDesktop && !isPanelOpen}>
                    <SidePanel onInterview={interview} onSurvey={survey} />
                </div>
            </main>
        </div>
    );
}

/** The app: a story panel, the world canvas and the output panel around one `<Diagram>` (drawers on phones). */
export function App() {
    return (
        <Provider store={store}>
            <Diagram<EntityCell, RelationCell> onIncrementalCellsChange={forwardDelta} interactions={INTERACTIONS}>
                <Workspace />
            </Diagram>
        </Provider>
    );
}
