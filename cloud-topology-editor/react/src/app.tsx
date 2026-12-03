import { useCallback, useEffect, useRef, useState } from 'react';
import { GraphProvider, useGraph, type CellRecord } from '@joint/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TopologyCanvas } from '@/components/canvas/topology-canvas';
import { TopBar } from '@/components/panels/top-bar';
import { PaletteRail } from '@/components/panels/palette-rail';
import { InspectorPanel } from '@/components/panels/inspector-panel';
import {
    SERVICE_CARD_SIZE,
    SERVICE_CATALOG,
    SERVICE_PORTS,
    ZONE_CATALOG,
} from '@/data/catalog';
import { getPresetById } from '@/data/presets';
import {
    isZoneNode,
    type PresetId,
    type RoutingMode,
    type ServiceKind,
    type TopologyNodeData,
    type ZoneKind,
} from '@/types/topology';

interface EditorShellProps {
  readonly activePreset: PresetId;
  readonly onSelectPreset: (preset: PresetId) => void;
  readonly presetVersion: number;
  readonly onResetPreset: () => void;
  readonly routingMode: RoutingMode;
  readonly onSelectRouting: (mode: RoutingMode) => void;
  readonly trafficActive: boolean;
  readonly onToggleTraffic: () => void;
  readonly darkMode: boolean;
  readonly onToggleDarkMode: () => void;
}

function EditorShell({
    activePreset,
    onSelectPreset,
    presetVersion,
    onResetPreset,
    routingMode,
    onSelectRouting,
    trafficActive,
    onToggleTraffic,
    darkMode,
    onToggleDarkMode,
}: EditorShellProps) {
    const { graph, setCell } = useGraph();
    const [selectedCellId, setSelectedCellId] = useState<string | null>(null);
    const [mobilePaletteOpen, setMobilePaletteOpen] = useState(false);
    const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
    const nextCounterRef = useRef(1);

    // Delete selected cell with Delete / Backspace.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!selectedCellId) return;
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
                return;
            }
            if (event.key === 'Delete' || event.key === 'Backspace') {
                const cell = graph.getCell(selectedCellId);
                if (!cell) return;
                event.preventDefault();
                graph.startBatch('keyboard-delete');
                try {
                    cell.remove();
                } finally {
                    graph.stopBatch('keyboard-delete');
                }
                setSelectedCellId(null);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [graph, selectedCellId]);

    const addZoneAt = useCallback(
        (zoneKind: ZoneKind, position?: { x: number; y: number }) => {
            const item = ZONE_CATALOG.find((z) => z.zoneKind === zoneKind) ?? ZONE_CATALOG[0];
            const count = nextCounterRef.current++;
            const id = `zone-${zoneKind}-${count}`;
            const pos = position ?? { x: 140 + (count % 5) * 36, y: 120 + (count % 5) * 32 };
            setCell({
                id,
                type: 'element',
                position: pos,
                size: { ...item.defaultSize },
                z: zoneKind === 'vpc' ? 1 : 3,
                data: {
                    nodeKind: 'zone',
                    zoneKind: item.zoneKind,
                    title: `${item.defaultTitle} ${count}`,
                    cidr: item.defaultCidr,
                    region: item.defaultRegion,
                    collapsed: false,
                },
            });
            setSelectedCellId(id);
        },
        [setCell]
    );

    const addServiceAt = useCallback(
        (serviceKind: ServiceKind, position?: { x: number; y: number }) => {
            const item = SERVICE_CATALOG.find((s) => s.serviceKind === serviceKind) ?? SERVICE_CATALOG[0];
            const count = nextCounterRef.current++;
            const id = `svc-${serviceKind}-${count}`;
            const pos = position ?? { x: 220 + (count % 6) * 32, y: 200 + (count % 5) * 32 };

            // If dropped over an expanded zone, automatically embed inside the deepest matching zone.
            let parentId: string | undefined;
            if (position) {
                const hitZones = graph
                    .findModelsFromPoint(position)
                    .filter((el) => {
                        const data = el.prop('data') as TopologyNodeData | undefined;
                        return Boolean(data && isZoneNode(data) && !data.collapsed);
                    })
                    .sort((a, b) => b.getAncestors().length - a.getAncestors().length);
                if (hitZones.length > 0) {
                    parentId = String(hitZones[0].id);
                }
            }

            setCell({
                id,
                type: 'element',
                position: {
                    x: Math.round(pos.x - SERVICE_CARD_SIZE.width / 2),
                    y: Math.round(pos.y - SERVICE_CARD_SIZE.height / 2),
                },
                size: SERVICE_CARD_SIZE,
                portMap: SERVICE_PORTS,
                parent: parentId,
                z: 8,
                data: {
                    nodeKind: 'service',
                    serviceKind: item.serviceKind,
                    title: item.defaultTitle,
                    runtime: item.defaultRuntime,
                    tier: item.defaultTier,
                    replicas: item.defaultReplicas,
                    status: 'healthy',
                },
            });
            setSelectedCellId(id);
        },
        [setCell, graph]
    );

    const handleDropCatalogItem = useCallback(
        (payload: string, point: { x: number; y: number }) => {
            const [kind, value] = payload.split(':');
            if (kind === 'zone') {
                addZoneAt(value as ZoneKind, point);
            } else if (kind === 'service') {
                addServiceAt(value as ServiceKind, point);
            }
        },
        [addZoneAt, addServiceAt]
    );

    const handleExportJson = useCallback(() => {
        const json = JSON.stringify(graph.toJSON(), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${activePreset}-topology.json`;
        link.click();
        URL.revokeObjectURL(url);
    }, [activePreset, graph]);

    return (
        <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--ct-canvas)] text-[var(--ct-ink)]">
            <TopBar
                activePreset={activePreset}
                onSelectPreset={(preset) => {
                    setSelectedCellId(null);
                    onSelectPreset(preset);
                }}
                routingMode={routingMode}
                onSelectRouting={onSelectRouting}
                trafficActive={trafficActive}
                onToggleTraffic={onToggleTraffic}
                darkMode={darkMode}
                onToggleDarkMode={onToggleDarkMode}
                onReset={() => {
                    setSelectedCellId(null);
                    onResetPreset();
                }}
                onExportJson={handleExportJson}
                mobilePaletteOpen={mobilePaletteOpen}
                onToggleMobilePalette={() => {
                    setMobilePaletteOpen((prev) => !prev);
                    setMobileInspectorOpen(false);
                }}
                mobileInspectorOpen={mobileInspectorOpen}
                onToggleMobileInspector={() => {
                    setMobileInspectorOpen((prev) => !prev);
                    setMobilePaletteOpen(false);
                }}
            />

            {/* Compact routing strip for tablet & mobile (< lg) */}
            <div
                className="flex lg:hidden w-full max-w-full items-center gap-1 border-b border-[var(--ct-border)] bg-[var(--ct-surface-subtle)] px-2 py-1.5"
                role="radiogroup"
                aria-label="Link routing mode"
            >
                {(['orthogonal', 'manhattan', 'smooth', 'straight'] as const).map((mode) => (
                    <button
                        key={mode}
                        type="button"
                        role="radio"
                        aria-checked={routingMode === mode}
                        onClick={() => onSelectRouting(mode)}
                        className={
                            routingMode === mode
                                ? 'min-w-0 flex-1 truncate rounded-[5px] bg-[var(--ct-surface)] px-1.5 py-1 text-[11.5px] font-semibold text-[var(--ct-ink)] shadow-[var(--ct-shadow-sm)] capitalize'
                                : 'min-w-0 flex-1 truncate rounded-[5px] px-1.5 py-1 text-[11.5px] font-medium text-[var(--ct-ink-muted)] capitalize'
                        }
                    >
                        {mode}
                    </button>
                ))}
            </div>

            <main className="relative flex min-h-0 flex-1 overflow-hidden">
                {/* Desktop left rail + Mobile slide-over palette */}
                <div
                    className={
                        mobilePaletteOpen
                            ? 'fixed inset-y-13 left-0 z-40 flex shadow-[var(--ct-shadow-md)] lg:static lg:z-auto lg:shadow-none'
                            : 'hidden lg:flex'
                    }
                >
                    <PaletteRail
                        onAddZone={(kind) => {
                            addZoneAt(kind);
                            setMobilePaletteOpen(false);
                        }}
                        onAddService={(kind) => {
                            addServiceAt(kind);
                            setMobilePaletteOpen(false);
                        }}
                    />
                </div>

                {(mobilePaletteOpen || mobileInspectorOpen) && (
                    <div
                        className="fixed inset-0 top-13 z-30 bg-black/25 lg:hidden"
                        onClick={() => {
                            setMobilePaletteOpen(false);
                            setMobileInspectorOpen(false);
                        }}
                        aria-hidden="true"
                    />
                )}

                <TopologyCanvas
                    selectedCellId={selectedCellId}
                    onSelectCell={setSelectedCellId}
                    routingMode={routingMode}
                    trafficActive={trafficActive}
                    darkMode={darkMode}
                    presetVersion={presetVersion}
                    onDropCatalogItem={handleDropCatalogItem}
                />

                {/* Desktop right inspector + Mobile slide-over inspector */}
                <div
                    className={
                        mobileInspectorOpen
                            ? 'fixed inset-y-13 right-0 z-40 flex shadow-[var(--ct-shadow-md)] lg:static lg:z-auto lg:shadow-none'
                            : 'hidden lg:flex'
                    }
                >
                    <InspectorPanel
                        selectedCellId={selectedCellId}
                        onClearSelection={() => setSelectedCellId(null)}
                    />
                </div>
            </main>
        </div>
    );
}

export default function App() {
    const [activePreset, setActivePreset] = useState<PresetId>('production-ecommerce');
    const [presetVersion, setPresetVersion] = useState(0);
    const [routingMode, setRoutingMode] = useState<RoutingMode>('orthogonal');
    const [trafficActive, setTrafficActive] = useState(false);
    const [darkMode, setDarkMode] = useState(false);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', darkMode);
    }, [darkMode]);

    const preset = getPresetById(activePreset);
    const initialCells: ReadonlyArray<CellRecord<TopologyNodeData>> = preset.cells;

    const handleSelectPreset = (nextPreset: PresetId) => {
        setActivePreset(nextPreset);
        setPresetVersion((v) => v + 1);
    };

    const handleResetPreset = () => {
        setPresetVersion((v) => v + 1);
    };

    return (
        <TooltipProvider delayDuration={250}>
            <GraphProvider key={`${activePreset}-${presetVersion}`} initialCells={initialCells}>
                <EditorShell
                    activePreset={activePreset}
                    onSelectPreset={handleSelectPreset}
                    presetVersion={presetVersion}
                    onResetPreset={handleResetPreset}
                    routingMode={routingMode}
                    onSelectRouting={setRoutingMode}
                    trafficActive={trafficActive}
                    onToggleTraffic={() => setTrafficActive((prev) => !prev)}
                    darkMode={darkMode}
                    onToggleDarkMode={() => setDarkMode((prev) => !prev)}
                />
            </GraphProvider>
        </TooltipProvider>
    );
}
