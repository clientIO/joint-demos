import { useEffect, useMemo, useState } from 'react';
import type { dia, mvc } from '@joint/plus';
import {
    FreeTransform,
    Paper,
    PaperScroller,
    Selection,
    Snaplines,
    useSelectionCollection,
    useCells,
    useGraph,
    useOnPaperEvents,
    usePaper,
    usePaperScroller,
    type CellId,
    type CellInteractivity,
    type CellRecord,
    type Computed,
    type PaperProps,
    type SelectionFramesOptions,
    type SelectionProps,
    type SnaplinesCanSnap,
} from '@joint/react-plus';
import { screenOf } from '../shapes/diagram';
import { specOf } from '../shapes/registry';
import { createSurfaceDefs, SurfaceDefsContext } from '../shapes/surface';
import { isShapeData } from '../shapes/shape-data';
import { ShapeNode } from '../shapes/shape-node';
import { ConnectionFrame } from './connection-frame';
import { CONNECTION_OPTIONS, connectionStrategy, GRID_SIZE } from './connection-rules';
import { HoveredCellProvider, HoverFrame } from './hover-frame';
import { lockedIdsOf, LockedCellsContext } from './locks';
import { FIT_OPTIONS, PAPER_ID, SELECTION_PADDING } from './paper-id';
import { usePreferences } from './preferences';
import { PlantControls, RunMode } from '../runtime';
import { CellMenu } from './cell-menu';
import { ANCHOR_NAMESPACE } from './grid-side-anchor';
import { EditInteractions } from './edit-interactions';
import { isDuplicateEvent } from './stencil-drag';
import { isGroupCell } from './group-levels';
import { DerivedPorts } from './derived-ports';
import { GroupFrames } from './groups';
import { SurfaceDefsHost } from './surface-defs-host';
import { KeyboardShortcuts } from './keyboard-shortcuts';
import { Minimap } from './minimap';
import { connectedPortsOf } from './selectors';
import { transformPropsOf } from './transform';
import './canvas.css';

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 3;
// A click still counts as a click when the pointer moves this much, and moves nothing.
const CLICK_THRESHOLD = 10;
// A thick line of the grid every this many thin ones.
const MAJOR_GRID_FACTOR = 5;

/** The grid while editing: thin lines and thick ones, in the tones of the canvas. */
const GRID: PaperProps['drawGrid'] = {
    name: 'doubleMesh',
    args: [
        { color: 'var(--canvas-grid)', thickness: 1 },
        { color: 'var(--canvas-grid-major)', thickness: 1.5, scaleFactor: MAJOR_GRID_FACTOR },
    ],
};

/**
 * The defaults of the links: an end at a port is anchored at its center (rotated with the element), an end on
 * a side at the anchor the connection strategy put there; each link has its own router and connector.
 */
const LINK_DEFAULTS: PaperProps['linkRouting'] = {
    defaultAnchor: { name: 'center', args: { useModelGeometry: true, rotate: true }},
    defaultConnectionPoint: { name: 'anchor' },
};

// A dragged link end snaps to the ports (or the sides) nearby, and in line with the other points of its link.
const SNAP_LINKS = { radius: 2 * GRID_SIZE };
const SNAP_LINKS_SELF = { distance: GRID_SIZE };

/** Where a dragged link end would connect: outlined in the color of the selection. */
const HIGHLIGHTING: PaperProps['highlighting'] = {
    connecting: { name: 'mask', options: { padding: 3, attrs: { stroke: 'var(--selection)', strokeWidth: 2, strokeLinejoin: 'round' }}},
};

/**
 * What the user can do with a cell while editing: move the elements, move a link as a whole only while it is
 * attached to nothing; the links come from the palette, not from the ports. A selected member of a group moves on
 * its own, any other one moves the group it is in.
 */
const editInteractivityOf = (selection: mvc.Collection<dia.Cell>): CellInteractivity => ({ model }) => ({
    elementMove: true,
    linkMove: model.isLink() && !model.getSourceCell() && !model.getTargetCell(),
    addLinkFromMagnet: false,
    labelMove: false,
    stopDelegation: selection.has(model),
});

/** A drag with Cmd / Ctrl drags a copy of the pressed cell: the selection doesn't move. */
const ALLOW_TRANSLATE: SelectionProps['allowTranslate'] = ({ event }) => !isDuplicateEvent(event);

/**
 * The frames of the selected shapes: a group's dashed (it draws nothing of its own). A connection is outlined along its
 * route instead (see `ConnectionFrame`).
 */
const FRAMES: SelectionFramesOptions = {
    shouldRender: (model) => !model.isLink(),
    className: (model) => (isGroupCell(model) ? 'scada-group-frame' : ''),
    margin: SELECTION_PADDING,
};

// The screen doesn't snap to the elements; they snap to it.
const canSnap: SnaplinesCanSnap = ({ model }) => {
    const data: unknown = model.get('data');
    return !isShapeData(data) || data.kind !== 'Screen';
};

const selectIds = (cells: ReadonlyArray<Computed<CellRecord>>): readonly CellId[] => cells.map((cell) => cell.id);
const isSameIds = (a: readonly CellId[], b: readonly CellId[]) => a.length === b.length && a.every((id, index) => id === b[index]);

/** The resize and rotate handles of the one selected element: not shorter than its connected ports take. */
function SelectedElementHandles({ id }: { readonly id: CellId }) {
    // By `useCells`: a cell selected before the store has it (just added), or removed meanwhile, resolves to none.
    const kind = useCells(id, (cell) => (cell?.type === 'element' && isShapeData(cell.data) ? cell.data.kind : undefined));
    const connected = useCells((cells) => connectedPortsOf(cells, id));
    const spec = specOf(kind);
    if (!spec || spec.kind === 'Group') {
        return null;
    }
    const connectedPorts = connected === '' ? [] : connected.split(' ');
    return <FreeTransform cell={id} {...transformPropsOf(spec, connectedPorts)} usePaperScale padding={SELECTION_PADDING} />;
}

/** The handles of the selection: an element alone can be resized and rotated. */
function SelectionHandles() {
    const { collection } = useSelectionCollection();
    const ids = useCells(collection, selectIds, isSameIds);
    if (ids.length !== 1) {
        return null;
    }
    return <SelectedElementHandles key={ids[0]} id={ids[0]} />;
}

// In run mode the diagram is fitted larger than its size too: the panels are hidden, there is room for it.
const RUN_FIT_OPTIONS = { ...FIT_OPTIONS, padding: 50, maxScale: 2 };
/** The screen fills the canvas, at any scale. A new object for each zoom: the scroller writes into the options. */
const screenFitOptions = () => ({ padding: 0, maxScale: Infinity });

interface FitViewProps {
    readonly version: number;
    readonly isRunning: boolean;
    readonly isScreenShown: boolean;
}

/**
 * Fits the view when a diagram is opened and when the mode changes: in run mode a screen fills the window (what the
 * operator sees), otherwise the whole diagram - by the model (`zoomToFit()` and the screen's box), so it waits for no
 * rendering. The screen shown is the whole canvas: the cells clipped to it, fitted again when the canvas is resized
 * (nothing pans nor zooms it, see `SCREEN_INTERACTIONS`).
 */
function FitView({ version, isRunning, isScreenShown }: FitViewProps) {
    const { paperScroller, zoomToFit } = usePaperScroller(PAPER_ID);
    const { paper } = usePaper(PAPER_ID);
    const { graph } = useGraph();
    useOnPaperEvents(PAPER_ID, {
        // A pinch of a trackpad (a wheel with Ctrl) is the canvas's: with the screen shown it zooms nothing - not the
        // page either (the paper keeps a pinch from the page only for a listener of it).
        'paper:pinch': () => {},
        'paper:pan': (event) => {
            if (isScreenShown) {
                event.preventDefault();
            }
        },
    });
    // Once for each opened diagram (`version`) and mode.
    useEffect(() => {
        if (!paperScroller || graph.getCells().length === 0) {
            return;
        }
        const fit = () => {
            if (isRunning) {
                const screen = screenOf(graph);
                if (screen) {
                    paperScroller.zoomToRect(screen.getBBox(), screenFitOptions());
                    return;
                }
            }
            zoomToFit(isRunning ? RUN_FIT_OPTIONS : FIT_OPTIONS);
        };
        // WORKAROUND (@joint/react-plus 4.3.5, https://github.com/clientIO/joint-plus/issues/1028): `<Overlay>`
        // re-renders on a zoom with `flushSync()`, which React does not do inside an effect (an error in the console
        // for each overlay): the view is fitted right after it.
        let isCancelled = false;
        queueMicrotask(() => !isCancelled && fit());
        return () => {
            isCancelled = true;
        };
    }, [version, isRunning, paperScroller, zoomToFit, graph]);
    useEffect(() => {
        if (!isScreenShown || !paper || !paperScroller) {
            return;
        }
        const screen = screenOf(graph);
        if (!screen) {
            return;
        }
        /*
         * Everything of the paper is clipped to the screen: the cells and the controls over them (HTML, in the
         * element of the paper) - in its pixels, again whenever the paper is zoomed, moved or resized.
         */
        const clipToScreen = () => {
            const box = paper.localToPaperRect(screen.getBBox());
            const right = paper.el.clientWidth - box.x - box.width;
            const bottom = paper.el.clientHeight - box.y - box.height;
            paper.el.style.setProperty('clip-path', `inset(${box.y}px ${right}px ${bottom}px ${box.x}px)`);
        };
        clipToScreen();
        paper.on('scale translate resize', clipToScreen);
        // The canvas resized (the window, the full screen): the screen fills it again - in the next frame, after the
        // scroller kept its own view on the resize.
        let frame = 0;
        const resizes = new ResizeObserver(() => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                paperScroller.zoomToRect(screen.getBBox(), screenFitOptions());
                clipToScreen();
            });
        });
        resizes.observe(paperScroller.el);
        return () => {
            cancelAnimationFrame(frame);
            resizes.disconnect();
            paper.off('scale translate resize', clipToScreen);
            paper.el.style.removeProperty('clip-path');
        };
    }, [isScreenShown, graph, paper, paperScroller]);
    return null;
}

interface DiagramCanvasProps {
    readonly isRunning: boolean;
    /** Run mode shows the screen only: it fills the canvas, clipped, not panned nor zoomed. */
    readonly isScreenShown: boolean;
    /** The minimap: off on a phone. */
    readonly hasMinimap: boolean;
    /** Bumped when another diagram is opened: the view is fitted to it. */
    readonly diagramVersion: number;
}

/** The diagram in a scrollable, zoomable paper: edited, or run (nothing moves but the plant). */
export function DiagramCanvas({ isRunning, isScreenShown, hasMinimap, diagramVersion }: DiagramCanvasProps) {
    const [preferences] = usePreferences();
    const { collection } = useSelectionCollection();
    const editInteractivity = useMemo(() => editInteractivityOf(collection), [collection]);
    const lockedIds = useCells(lockedIdsOf);
    // The gradients of the surfaces, once in the paper (not in each element).
    const [surfaceDefs] = useState(createSurfaceDefs);
    return (
        <SurfaceDefsContext value={surfaceDefs}>
            <LockedCellsContext value={lockedIds}>
                <HoveredCellProvider isActive={!isRunning}>
                    <div className="scada-canvas relative size-full">
                        <PaperScroller className="scada-scroller size-full touch-none" minZoom={MIN_ZOOM} maxZoom={MAX_ZOOM} tabIndex={0} role="application" aria-label={isRunning ? 'Plant, running' : 'Plant diagram, editing'}>
                            <Paper
                                id={PAPER_ID}
                                className="scada-diagram size-full"
                                renderElement={ShapeNode}
                                gridSize={GRID_SIZE}
                                drawGrid={isRunning ? false : GRID}
                                drawGridSize={2 * GRID_SIZE}
                                linkRouting={LINK_DEFAULTS}
                                anchorNamespace={ANCHOR_NAMESPACE}
                                connectionStrategy={connectionStrategy}
                                snapLinks={SNAP_LINKS}
                                snapLinksSelf={SNAP_LINKS_SELF}
                                highlighting={HIGHLIGHTING}
                                linkPinning
                                markAvailable={false}
                                options={CONNECTION_OPTIONS}
                                renderLink={isRunning ? undefined : ConnectionFrame}
                                interactive={isRunning ? false : editInteractivity}
                                clickThreshold={CLICK_THRESHOLD}
                                moveThreshold={CLICK_THRESHOLD}
                            >
                                {!isRunning && <Selection wrapper={false} frames={FRAMES} allowTranslate={ALLOW_TRANSLATE} />}
                                <SurfaceDefsHost surfaceDefs={surfaceDefs} />
                                <DerivedPorts />
                                {!isRunning && <GroupFrames />}
                                {!isRunning && <SelectionHandles />}
                                {!isRunning && <HoverFrame />}
                                {!isRunning && preferences.snaplines && <Snaplines usePaperGrid canSnap={canSnap} />}
                                {isRunning ? <RunMode /> : <PlantControls isInert />}
                            </Paper>
                            <FitView version={diagramVersion} isRunning={isRunning} isScreenShown={isScreenShown} />
                            {!isRunning && <CellMenu />}
                            {!isRunning && <KeyboardShortcuts />}
                            {!isRunning && <EditInteractions />}
                        </PaperScroller>
                        {hasMinimap && !isRunning && <Minimap />}
                    </div>
                </HoveredCellProvider>
            </LockedCellsContext>
        </SurfaceDefsContext>
    );
}
