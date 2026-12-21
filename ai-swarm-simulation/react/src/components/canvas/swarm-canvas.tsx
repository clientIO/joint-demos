import { Minus, Plus, Scan, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Navigator, Paper, PaperScroller, Selection, useCells, usePaperScroller, usePaperScrollerViewport, useSelection, type RenderElement, type RenderLink } from '@joint/react-plus';
import type { EntityData, EntityKind, RelationData, SwarmCell } from '@/features/model';
import { selectIdsByKind } from '@/features/graph/world-from-cells';
import { JointJSBadge } from '@/components/brand/jointjs-badge';
import { useAppSelector } from '@/store/store';
import { cellsSelectors } from '@/store/cells-slice';
import { EntityNode } from './entity-node';
import { ForceLayoutDriver } from './force-layout-driver';
import { RelationLink } from './relation-link';

const renderElement: RenderElement<EntityData> = (data) => <EntityNode {...data} />;
const renderLink: RenderLink<RelationData> = (data) => <RelationLink {...data} />;

/** Views mount a little before they scroll into view, so the fade-in plays off-screen edge, not in the middle. */
const VIRTUAL_RENDERING = { margin: 160 } as const;

/** Circles are selected by a ring in the node itself; the library frames and handles would box them. */
const SELECTION_FRAMES = false;
const SELECTION_WRAPPER = false;

const KIND_LABEL: Readonly<Record<EntityData['kind'], string>> = {
    person: 'People',
    organization: 'Organisations',
    place: 'Places',
    event: 'Events',
    topic: 'Topics',
    asset: 'Assets',
};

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

function ZoomControls() {
    const { setZoom, zoomToFit } = usePaperScroller();
    const button = 'pressable grid size-11 place-items-center lg:size-9 text-ink-2 hover:bg-surface-2 hover:text-ink';
    return (
        <div className="absolute right-3 bottom-3 flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-float" role="group" aria-label="Zoom">
            <button type="button" className={button} aria-label="Zoom in" onClick={() => setZoom((zoom) => zoom * 1.25)}><Plus className="size-4" /></button>
            <button type="button" className={`${button} border-y border-line`} aria-label="Zoom out" onClick={() => setZoom((zoom) => zoom / 1.25)}><Minus className="size-4" /></button>
            <button type="button" className={button} aria-label="Fit the world to the view" onClick={() => zoomToFit({ useModelGeometry: true, maxScale: 1.1, contentMargin: 96 })}><Scan className="size-4" /></button>
        </div>
    );
}

function Minimap() {
    const hasCells = useAppSelector((state) => cellsSelectors.selectTotal(state.cells) > 0);
    if (!hasCells) return null;
    return <Navigator className="absolute bottom-3 left-3 h-[96px] w-[150px] overflow-hidden rounded-lg border border-line shadow-float max-sm:hidden!" showLinks={false} />;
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
            <p className="max-w-xs text-center text-[15px] leading-relaxed text-muted animate-rise">
                Pick a story, ask a question and run the swarm: the world appears here.
            </p>
        </div>
    );
}

/** The living graph: infinite scroller, force-laid nodes, pulsing links, minimap and controls. */
export function SwarmCanvas() {
    const sectionRef = useRef<HTMLElement>(null);
    return (
        <section ref={sectionRef} className="relative min-w-0 flex-1 canvas-dots" aria-label="Simulation canvas">
            {/* Virtual rendering: only views inside the viewport (plus a margin) are mounted, so a 500-node world stays smooth. */}
            <PaperScroller className="absolute inset-0" minZoom={0.3} maxZoom={2.2} virtualRendering={VIRTUAL_RENDERING} tabIndex={0} aria-label="World map: pan with a drag, zoom with the wheel">
                <Paper
                    className="size-full"
                    renderElement={renderElement}
                    renderLink={renderLink}
                    drawGrid={false}
                    gridSize={1}
                    interactive={{ linkMove: false, labelMove: false, elementMove: true }}
                >
                    <Selection frames={SELECTION_FRAMES} wrapper={SELECTION_WRAPPER} />
                </Paper>
            </PaperScroller>
            <ForceLayoutDriver />
            <PaperScaleVariable target={sectionRef} />
            <Legend />
            <EmptyCanvasHint />
            <Minimap />
            <ZoomControls />
            <div className="absolute right-3 bottom-[156px] sm:bottom-3 sm:right-[60px]">
                <JointJSBadge />
            </div>
        </section>
    );
}
