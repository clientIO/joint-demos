import { Map as MapIcon, Minus, Plus, Scan, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { Navigator, Paper, PaperScroller, Selection, useCells, usePaperScroller, usePaperScrollerViewport, useSelection, type RenderElement, type RenderLink } from '@joint/react-plus';
import { KIND_LABEL, type EntityData, type EntityKind, type RelationData, type SwarmCell } from '@/features/model';
import { selectIdsByKind } from '@/features/graph/world-from-cells';
import { JointJSBadge } from '@/components/brand/jointjs-badge';
import { useAppSelector } from '@/store/store';
import { cellsSelectors } from '@/store/cells-slice';
import { EntityNode } from './entity-node';
import { useFitWorld } from './camera';
import { ForceLayoutDriver } from './force-layout-driver';
import { RelationLink } from './relation-link';
import { LevelOfDetail } from './level-of-detail';

const renderElement: RenderElement<EntityData> = (data) => <EntityNode {...data} />;
const renderLink: RenderLink<RelationData> = (data) => <RelationLink {...data} />;

/**
 * Above this many cells the ties are plain JointJS links, without a React
 * renderer: one portal per tie (for reply tokens and hover labels) is the
 * biggest cost of a world with thousands of ties.
 */
const LINK_OVERLAY_MAX_CELLS = 1500;

/** Views mount a little before they scroll into view, so the fade-in plays off-screen edge, not in the middle. */
const VIRTUAL_RENDERING = { margin: 160 } as const;
/** Far enough out to frame a world of a few hundred nodes; the fit picks the actual zoom. */
const MIN_ZOOM = 0.05;

/** Circles are selected by a ring in the node itself; the library frames and handles would box them. */
const SELECTION_FRAMES = false;
const SELECTION_WRAPPER = false;
/** Nodes drag; links and their labels stay put. */
const INTERACTIVE = { linkMove: false, labelMove: false, elementMove: true } as const;


/** Same members in the same order: the selected-ids list only re-renders the legend when it really changes. */
function isSameIds(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * The kinds in this world, each a toggle: on selects every node of that kind
 * (added to whatever is selected), off takes them out again. Whether a kind is
 * on is read from the selection itself, so picking nodes by hand keeps the
 * chips honest.
 */
function Legend() {
    const kinds = useAppSelector((state) => state.simulation.entityKinds);
    const idsByKind = useAppSelector(selectIdsByKind);
    const { collection, selectCells } = useSelection();
    const selectedIds = useCells<SwarmCell, readonly string[]>(collection, (cells) => cells.map((cell) => String(cell.id)), isSameIds);
    if (kinds.length === 0) return null;
    const selected = new Set(selectedIds);

    const toggle = (kind: EntityKind, isOn: boolean) => {
        const ids = new Set(idsByKind.get(kind));
        selectCells((previous) => {
            const kept = previous.filter((cell) => !ids.has(String(cell.id)));
            return isOn ? kept : [...kept, ...ids];
        });
    };

    return (
        <ul className="absolute top-3 left-3 flex flex-wrap gap-1" aria-label="Select nodes by kind">
            {kinds.map((kind) => {
                const ids = idsByKind.get(kind) ?? [];
                const isOn = ids.length > 0 && ids.every((id) => selected.has(id));
                return (
                    <li key={kind} className="animate-rise">
                        <button
                            type="button"
                            aria-pressed={isOn}
                            disabled={ids.length === 0}
                            className={`pressable flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] transition-colors duration-150 max-lg:h-10 ${isOn ? 'border-line-strong bg-surface text-ink shadow-float' : 'border-line bg-surface/60 text-muted hover:border-line-strong hover:text-ink'}`}
                            onClick={() => toggle(kind, isOn)}
                        >
                            <span className={`size-2 rounded-full transition-transform duration-150 ${isOn ? 'scale-125' : ''}`} style={{ background: `var(--kind-${kind})` }} aria-hidden="true" />
                            {KIND_LABEL[kind]}
                            <span className="tabular-nums text-muted">{ids.length}</span>
                        </button>
                    </li>
                );
            })}
            {selectedIds.length > 1 ? (
                <li className="animate-rise">
                    <button type="button" className="pressable flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[11.5px] font-medium text-ink hover:border-line-strong max-lg:h-10" onClick={() => selectCells([])}>
                        <X className="size-3" aria-hidden="true" /> {selectedIds.length} selected
                    </button>
                </li>
            ) : null}
        </ul>
    );
}

interface ZoomControlsProps {
    readonly isMapOpen: boolean;
    readonly onToggleMap: () => void;
}

function ZoomControls({ isMapOpen, onToggleMap }: ZoomControlsProps) {
    const { setZoom } = usePaperScroller();
    const fitWorld = useFitWorld();
    const hasCells = useAppSelector((state) => cellsSelectors.selectTotal(state.cells) > 0);
    const button = 'pressable grid size-11 place-items-center lg:size-9 text-ink-2 hover:bg-surface-2 hover:text-ink';
    return (
        <div className="absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-float" role="group" aria-label="Zoom">
            <button type="button" className={button} aria-label="Zoom in" onClick={() => setZoom((zoom) => zoom * 1.25)}><Plus className="size-4" /></button>
            <button type="button" className={`${button} border-y border-line`} aria-label="Zoom out" onClick={() => setZoom((zoom) => zoom / 1.25)}><Minus className="size-4" /></button>
            <button type="button" className={button} aria-label="Fit the world to the view" onClick={fitWorld}><Scan className="size-4" /></button>
            {/* No world, no map: disabled (with the reason) instead of a toggle that seems to do nothing. */}
            <button
                type="button"
                className={`${button} border-t border-line disabled:cursor-not-allowed disabled:opacity-40 max-sm:hidden ${isMapOpen && hasCells ? 'bg-ink text-paper hover:bg-ink hover:text-paper' : ''}`}
                aria-label="Minimap"
                aria-pressed={isMapOpen && hasCells}
                disabled={!hasCells}
                title={hasCells ? (isMapOpen ? 'Hide the minimap' : 'Show the minimap') : 'The minimap appears once there is a world'}
                onClick={onToggleMap}
            >
                <MapIcon className="size-4" />
            </button>
        </div>
    );
}

/** An overview of a large world, on demand: always shown, it covered whatever the camera framed in its corner. */
function Minimap() {
    const hasCells = useAppSelector((state) => cellsSelectors.selectTotal(state.cells) > 0);
    if (!hasCells) return null;
    return <Navigator className="absolute bottom-3 left-3 h-[96px] w-[150px] overflow-hidden rounded-lg border border-line shadow-float animate-rise max-sm:hidden!" showLinks={false} />;
}

/** Exposes the current zoom as `--paper-scale` on the section, so labels can counter-scale in CSS. */
function PaperScaleVariable({ target }: { readonly target: React.RefObject<HTMLElement | null> }) {
    const zoom = usePaperScrollerViewport((viewport) => viewport.zoom);
    useLayoutEffect(() => {
        target.current?.style.setProperty('--paper-scale', String(zoom));
    }, [zoom, target]);
    return null;
}

function EmptyCanvasHint() {
    const isEmpty = useAppSelector((state) => cellsSelectors.selectTotal(state.cells) === 0);
    const phase = useAppSelector((state) => state.simulation.phase);
    if (!isEmpty || phase !== 'idle') return null;
    return (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <p className="max-w-sm rounded-full border border-line bg-surface/80 px-5 py-2.5 text-center text-[13.5px] text-ink-2 shadow-float animate-rise">
                Pick a story, ask a question and run the swarm: the world appears here.
            </p>
        </div>
    );
}

/** The living graph: infinite scroller, force-laid nodes, pulsing links, minimap and controls. */
export function SwarmCanvas() {
    const sectionRef = useRef<HTMLElement>(null);
    const hasLinkOverlays = useAppSelector((state) => cellsSelectors.selectTotal(state.cells) <= LINK_OVERLAY_MAX_CELLS);
    const [isMapOpen, setIsMapOpen] = useState(false);
    return (
        <section ref={sectionRef} className="relative min-w-0 flex-1 canvas-dots" aria-label="Simulation canvas">
            {/* Virtual rendering: only views inside the viewport (plus a margin) are mounted, so a 500-node world stays smooth. */}
            <PaperScroller className="absolute inset-0" minZoom={MIN_ZOOM} maxZoom={2.2} virtualRendering={VIRTUAL_RENDERING} tabIndex={0} aria-label="World map: pan with a drag, zoom with the wheel">
                <LevelOfDetail>
                    <Paper
                        className="size-full"
                        renderElement={renderElement}
                        renderLink={hasLinkOverlays ? renderLink : undefined}
                        drawGrid={false}
                        gridSize={1}
                        interactive={INTERACTIVE}
                    >
                        <Selection frames={SELECTION_FRAMES} wrapper={SELECTION_WRAPPER} />
                    </Paper>
                </LevelOfDetail>
            </PaperScroller>
            <ForceLayoutDriver />
            <PaperScaleVariable target={sectionRef} />
            <Legend />
            <EmptyCanvasHint />
            {isMapOpen ? <Minimap /> : null}
            <ZoomControls isMapOpen={isMapOpen} onToggleMap={() => setIsMapOpen((isOpen) => !isOpen)} />
            <div className="absolute right-3 bottom-[156px] sm:bottom-3 sm:right-[60px]">
                <JointJSBadge />
            </div>
        </section>
    );
}
