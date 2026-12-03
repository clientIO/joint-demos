import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dia, linkTools } from '@joint/core';
import {
    Paper,
    linkRoutingOrthogonal,
    linkRoutingSmooth,
    linkRoutingStraight,
    selectElementSize,
    useCell,
    useGraph,
    usePaper,
    type CellVisibilityParams,
    type RenderElement,
    type ValidateConnectionParams,
    type ValidateEmbeddingParams,
} from '@joint/react';
import { cn } from '@/lib/utils';
import { fitZoneToChildren } from '@/lib/zone-layout';
import { ZONE_STYLE_TOKENS } from '@/data/catalog';
import { buildLinkLabel, buildLinkStyle } from '@/data/presets';
import { isZoneNode, type RoutingMode, type TopologyNodeData } from '@/types/topology';
import { ServiceNode } from './service-node';
import { ZoneNode } from './zone-node';
import { CanvasControls } from './canvas-controls';
import jointLogoUrl from '@/assets/jointjs-logo.svg';

const EMBEDDING_HIGHLIGHTING: dia.Paper.Options['highlighting'] = {
    embedding: {
        name: 'mask',
        options: {
            padding: 4,
            attrs: {
                stroke: 'var(--ct-accent)',
                strokeWidth: 2.5,
                strokeLinejoin: 'round',
            },
        },
    },
};

const DRAW_GRID_LIGHT: dia.Paper.Options['drawGrid'] = {
    name: 'dot',
    args: { color: '#c8d0c4', thickness: 1.5 },
};

const DRAW_GRID_DARK: dia.Paper.Options['drawGrid'] = {
    name: 'dot',
    args: { color: '#273442', thickness: 1.5 },
};

const ROUTING_BUNDLES: Readonly<Record<RoutingMode, ReturnType<typeof linkRoutingOrthogonal>>> = {
    orthogonal: linkRoutingOrthogonal({ cornerRadius: 10, margin: 22 }),
    manhattan: {
        defaultRouter: {
            name: 'manhattan',
            args: {
                padding: 18,
                step: 10,
                startDirections: ['top', 'right', 'bottom', 'left'],
                endDirections: ['top', 'right', 'bottom', 'left'],
            },
        },
        defaultConnector: { name: 'rounded', args: { radius: 10 }},
        defaultAnchor: { name: 'midSide', args: { padding: 4 }},
        defaultConnectionPoint: { name: 'boundary' },
    },
    smooth: linkRoutingSmooth(),
    straight: linkRoutingStraight({ cornerRadius: 6 }),
};

function hasCollapsedAncestor(cell: dia.Cell): boolean {
    return cell.getAncestors().some((ancestor) => ancestor.prop('data/collapsed') === true);
}

function cellVisibility({ model }: CellVisibilityParams): boolean {
    if (model.isLink()) {
        const sourceCell = model.getSourceCell();
        const targetCell = model.getTargetCell();
        if (sourceCell && hasCollapsedAncestor(sourceCell)) return false;
        if (targetCell && hasCollapsedAncestor(targetCell)) return false;
        return true;
    }
    return !hasCollapsedAncestor(model);
}

function validateEmbedding({ child, parent }: ValidateEmbeddingParams): boolean {
    const parentData = parent.model.prop('data') as TopologyNodeData | undefined;
    const childData = child.model.prop('data') as TopologyNodeData | undefined;
    if (!parentData || !isZoneNode(parentData)) return false;
    if (parentData.collapsed) return false;
    if (childData && isZoneNode(childData)) {
    // Allow subnets/clusters inside VPCs, never a VPC inside a subnet.
        return parentData.zoneKind === 'vpc' && childData.zoneKind !== 'vpc';
    }
    return true;
}

function validateConnection({ source, target }: ValidateConnectionParams): boolean {
    if (source.id === target.id) return false;
    const sourceData = source.model.prop('data') as TopologyNodeData | undefined;
    const targetData = target.model.prop('data') as TopologyNodeData | undefined;
    // Connect services to services (zones act as architectural boundaries).
    if (!sourceData || !targetData) return false;
    return sourceData.nodeKind === 'service' && targetData.nodeKind === 'service';
}

function createDefaultLink() {
    return {
        type: 'link' as const,
        z: 12,
        style: buildLinkStyle('solid'),
        labelMap: {
            protocol: buildLinkLabel('HTTPS', '443'),
        },
        data: { protocol: 'HTTPS', port: '443', lineStyle: 'solid' },
    };
}

function MinimapCell({ data }: Readonly<{ data: TopologyNodeData }>) {
    const { width, height } = useCell(selectElementSize);
    if (isZoneNode(data)) {
        const tokens = ZONE_STYLE_TOKENS[data.zoneKind];
        return (
            <rect
                width={width}
                height={height}
                rx={8}
                ry={8}
                fill={tokens.fill}
                stroke={tokens.stroke}
                strokeWidth={3}
            />
        );
    }
    return (
        <rect
            width={width}
            height={height}
            rx={6}
            ry={6}
            fill="var(--ct-accent)"
            fillOpacity={0.75}
        />
    );
}

interface TopologyCanvasProps {
  readonly selectedCellId: string | null;
  readonly onSelectCell: (id: string | null) => void;
  readonly routingMode: RoutingMode;
  readonly trafficActive: boolean;
  readonly darkMode: boolean;
  readonly presetVersion: number;
  readonly onDropCatalogItem: (payload: string, point: { x: number; y: number }) => void;
}

export function TopologyCanvas({
    selectedCellId,
    onSelectCell,
    routingMode,
    trafficActive,
    darkMode,
    presetVersion,
    onDropCatalogItem,
}: TopologyCanvasProps) {
    const { graph } = useGraph();
    const { paper } = usePaper('topology-main');
    const containerRef = useRef<HTMLDivElement>(null);
    const panStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origTx: number;
    origTy: number;
  }>({ active: false, startX: 0, startY: 0, origTx: 0, origTy: 0 });

    const [zoomPercent, setZoomPercent] = useState(100);
    const [showMinimap, setShowMinimap] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth >= 768 : true
    );

    // Auto-resize parent containers when children move, resize, or change parent.
    useEffect(() => {
        const refitAncestors = (start: dia.Cell | null) => {
            let current = start;
            while (current && current.isElement()) {
                const data = current.prop('data') as TopologyNodeData | undefined;
                if (data && isZoneNode(data) && !data.collapsed) {
                    fitZoneToChildren(current, false);
                }
                current = current.getParentCell();
            }
        };

        const onPositionOrSize = (cell: dia.Cell) => {
            if (cell.isLink()) return;
            refitAncestors((cell as dia.Element).getParentCell());
        };

        const onParentChange = (cell: dia.Cell, newParentId?: string) => {
            if (cell.isLink()) return;
            const targetId = newParentId || (cell.previous('parent') as string | undefined);
            if (!targetId) return;
            const parent = graph.getCell(targetId);
            if (parent && parent.isElement()) {
                refitAncestors(parent);
            }
        };

        graph.on('change:position', onPositionOrSize);
        graph.on('change:size', onPositionOrSize);
        graph.on('change:parent', onParentChange);

        return () => {
            graph.off('change:position', onPositionOrSize);
            graph.off('change:size', onPositionOrSize);
            graph.off('change:parent', onParentChange);
        };
    }, [graph]);

    // Fit diagram to viewport on initial mount and whenever a new preset loads.
    const fitToViewport = useCallback(() => {
        if (!paper) return;
        const isCompact = typeof window !== 'undefined' && window.innerWidth < 640;
        paper.transformToFitContent({
            padding: isCompact ? 18 : 48,
            minScale: 0.2,
            maxScale: 1.15,
            horizontalAlign: 'middle',
            verticalAlign: 'middle',
        });
        const currentScale = paper.scale().sx;
        setZoomPercent(Math.round(currentScale * 100));
    }, [paper]);

    useEffect(() => {
        if (!paper) return;
        const rafId = requestAnimationFrame(() => {
            fitToViewport();
        });
        return () => cancelAnimationFrame(rafId);
    }, [paper, presetVersion, fitToViewport]);

    // Changing the routing preset updates paper options but does not re-route
    // already-drawn links, so request an explicit connection update on each link view.
    useEffect(() => {
        if (!paper) return;
        for (const link of paper.model.getLinks()) {
            const linkView = paper.findViewByModel(link) as dia.LinkView | null;
            linkView?.requestConnectionUpdate();
        }
    }, [paper, routingMode]);

    // Wheel zoom toward cursor.
    useEffect(() => {
        const el = containerRef.current;
        if (!el || !paper) return;

        const handleWheel = (event: WheelEvent) => {
            event.preventDefault();
            const current = paper.scale().sx;
            const delta = event.deltaY < 0 ? 1.08 : 0.92;
            const next = Math.min(2, Math.max(0.3, current * delta));
            const rect = el.getBoundingClientRect();
            const ox = event.clientX - rect.left;
            const oy = event.clientY - rect.top;
            const { tx, ty } = paper.translate();
            const ratio = next / current;
            paper.scale(next, next);
            paper.translate(ox - (ox - tx) * ratio, oy - (oy - ty) * ratio);
            setZoomPercent(Math.round(next * 100));
        };

        el.addEventListener('wheel', handleWheel, { passive: false });
        return () => el.removeEventListener('wheel', handleWheel);
    }, [paper]);

    // Blank-canvas drag panning.
    useEffect(() => {
        if (!paper) return;

        const onWindowMove = (event: PointerEvent) => {
            const state = panStateRef.current;
            if (!state.active) return;
            paper.translate(
                state.origTx + (event.clientX - state.startX),
                state.origTy + (event.clientY - state.startY)
            );
        };

        const onWindowUp = () => {
            panStateRef.current.active = false;
        };

        window.addEventListener('pointermove', onWindowMove);
        window.addEventListener('pointerup', onWindowUp);
        return () => {
            window.removeEventListener('pointermove', onWindowMove);
            window.removeEventListener('pointerup', onWindowUp);
        };
    }, [paper]);

    // Keyboard shortcut: '0' fits to screen.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
                return;
            }
            if (event.key === '0') {
                fitToViewport();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [fitToViewport]);

    const handleZoomStep = useCallback(
        (factor: number) => {
            if (!paper || !containerRef.current) return;
            const current = paper.scale().sx;
            const next = Math.min(2, Math.max(0.3, current * factor));
            const rect = containerRef.current.getBoundingClientRect();
            const cx = rect.width / 2;
            const cy = rect.height / 2;
            const { tx, ty } = paper.translate();
            const ratio = next / current;
            paper.scale(next, next);
            paper.translate(cx - (cx - tx) * ratio, cy - (cy - ty) * ratio);
            setZoomPercent(Math.round(next * 100));
        },
        [paper]
    );

    const handleAutoFitZones = useCallback(() => {
        graph.startBatch('auto-fit-zones');
        try {
            const zones = graph
                .getElements()
                .filter((el) => {
                    const data = el.prop('data') as TopologyNodeData | undefined;
                    return Boolean(data && isZoneNode(data) && !data.collapsed);
                })
            // Fit deepest nested zones first, then outer VPCs.
                .sort((a, b) => b.getAncestors().length - a.getAncestors().length);

            for (const zone of zones) {
                fitZoneToChildren(zone, false);
            }
        } finally {
            graph.stopBatch('auto-fit-zones');
        }
        fitToViewport();
    }, [graph, fitToViewport]);

    const renderElement: RenderElement<TopologyNodeData> = useCallback(
        (data) => {
            if (isZoneNode(data)) {
                return <ZoneNode data={data} selectedCellId={selectedCellId} />;
            }
            return <ServiceNode data={data} selectedCellId={selectedCellId} />;
        },
        [selectedCellId]
    );

    const renderMinimapElement: RenderElement<TopologyNodeData> = useCallback(
        (data) => <MinimapCell data={data} />,
        []
    );

    const handleBlankPointerDown = useCallback(
        ({ event }: { event: dia.Event }) => {
            onSelectCell(null);
            if (!paper) return;
            const nativeEvent = event.originalEvent as PointerEvent | MouseEvent | undefined;
            if (!nativeEvent) return;
            const { tx, ty } = paper.translate();
            panStateRef.current = {
                active: true,
                startX: nativeEvent.clientX,
                startY: nativeEvent.clientY,
                origTx: tx,
                origTy: ty,
            };
        },
        [onSelectCell, paper]
    );

    const handleCellPointerDown = useCallback(
        ({ view }: { view: dia.CellView }) => {
            onSelectCell(String(view.model.id));
        },
        [onSelectCell]
    );

    const handleLinkMouseEnter = useCallback(({ view }: { view: dia.LinkView }) => {
        view.addTools(
            new dia.ToolsView({
                tools: [
                    new linkTools.Vertices(),
                    new linkTools.Segments(),
                    new linkTools.Remove({ distance: 20 }),
                ],
            })
        );
    }, []);

    const handleLinkMouseLeave = useCallback(({ view }: { view: dia.LinkView }) => {
        view.removeTools();
    }, []);

    const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
    };

    const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        const payload = event.dataTransfer.getData('application/x-ct-catalog');
        if (!payload || !paper) return;
        const localPoint = paper.clientToLocalPoint({ x: event.clientX, y: event.clientY });
        onDropCatalogItem(payload, { x: Math.round(localPoint.x), y: Math.round(localPoint.y) });
    };

    const drawGrid = useMemo(() => (darkMode ? DRAW_GRID_DARK : DRAW_GRID_LIGHT), [darkMode]);
    const linkRouting = ROUTING_BUNDLES[routingMode];

    return (
        <div
            ref={containerRef}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={cn(
                'ct-paper-host relative h-full w-full flex-1 overflow-hidden bg-[var(--ct-canvas)]',
                trafficActive && 'ct-traffic-active'
            )}
        >
            <Paper
                id="topology-main"
                className="size-full"
                renderElement={renderElement}
                linkRouting={linkRouting}
                defaultLink={createDefaultLink}
                validateConnection={validateConnection}
                embeddingMode
                validateEmbedding={validateEmbedding}
                highlighting={EMBEDDING_HIGHLIGHTING}
                cellVisibility={cellVisibility}
                drawGrid={drawGrid}
                gridSize={10}
                labelsLayer
                overflow
                onBlankPointerDown={handleBlankPointerDown}
                onElementPointerDown={handleCellPointerDown}
                onLinkPointerDown={handleCellPointerDown}
                onLinkMouseEnter={handleLinkMouseEnter}
                onLinkMouseLeave={handleLinkMouseLeave}
            />

            <a
                href="https://github.com/clientIO/joint"
                target="_blank"
                rel="noopener noreferrer"
                className="absolute top-3.5 right-3.5 z-20 inline-flex items-center gap-2 rounded-[var(--ct-radius-md)] border border-[var(--ct-border)] bg-[var(--ct-surface)]/92 px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--ct-ink-secondary)] shadow-[var(--ct-shadow-sm)] backdrop-blur-sm transition-[border-color,color,background-color] duration-150 hover:border-[var(--ct-border-strong)] hover:text-[var(--ct-ink)]"
                aria-label="Built with JointJS — View on GitHub"
            >
                <img src={jointLogoUrl} alt="JointJS" className="h-3.5 w-auto" />
                <span>Built with JointJS</span>
                <svg
                    viewBox="0 0 16 16"
                    width="13"
                    height="13"
                    fill="currentColor"
                    aria-hidden="true"
                    className="text-[var(--ct-ink-muted)]"
                >
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
                </svg>
            </a>

            <CanvasControls
                zoomPercent={zoomPercent}
                showMinimap={showMinimap}
                onZoomIn={() => handleZoomStep(1.18)}
                onZoomOut={() => handleZoomStep(0.84)}
                onFitView={fitToViewport}
                onAutoFitZones={handleAutoFitZones}
                onToggleMinimap={() => setShowMinimap((prev) => !prev)}
            />

            {showMinimap && (
                <div
                    className="pointer-events-none absolute right-4 bottom-4 z-20 h-[132px] w-[204px] overflow-hidden rounded-[var(--ct-radius-md)] border border-[var(--ct-border)] bg-[var(--ct-surface)]/92 shadow-[var(--ct-shadow-md)] backdrop-blur-sm"
                    aria-label="Topology minimap"
                >
                    <div className="flex items-center justify-between border-b border-[var(--ct-border)] px-2.5 py-1 text-[10.5px] font-medium text-[var(--ct-ink-muted)]">
                        <span>Overview</span>
                        <span className="font-[family-name:var(--ct-font-mono)]">Live</span>
                    </div>
                    <div className="h-[106px] w-full">
                        <Paper
                            id="topology-minimap"
                            className="size-full"
                            interactive={false}
                            drawGrid={false}
                            transform="scale(0.14) translate(24px, 24px)"
                            renderElement={renderMinimapElement}
                            cellVisibility={cellVisibility}
                        />
                    </div>
                </div>
            )}
        </div>
    );
}
