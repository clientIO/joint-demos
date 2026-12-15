import { useEffect, useMemo, useRef, useState } from 'react';
import type { dia, mvc } from '@joint/plus';
import {
    FreeTransform,
    Navigator,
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
    type NavigatorElementStyleCallback,
    type NavigatorLinkStyleCallback,
    type NavigatorOptions,
    type PaperProps,
    type PortalSelector,
    type SelectionFramesOptions,
    type SelectionProps,
} from '@joint/react-plus';
import { screenOf } from '../shapes/diagram';
import { specOf } from '../shapes/registry';
import { createSurfaceDefs, SurfaceDefsContext } from '../shapes/surface';
import { isShapeData } from '../shapes/shape-data';
import { ShapeNode } from '../shapes/shape-node';
import { FRAME_SELECTOR } from '../connections/connections';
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
    defaultAnchor: { name: 'center', args: { useModelGeometry: true, rotate: true } },
    defaultConnectionPoint: { name: 'anchor' },
};

// A dragged link end snaps to the ports (or the sides) nearby, and in line with the other points of its link.
const SNAP_LINKS = { radius: 2 * GRID_SIZE };
const SNAP_LINKS_SELF = { distance: GRID_SIZE };

/** Where a dragged link end would connect: outlined in the color of the selection. */
const HIGHLIGHTING: PaperProps['highlighting'] = {
    connecting: { name: 'mask', options: { padding: 3, attrs: { stroke: 'var(--selection)', strokeWidth: 2, strokeLinejoin: 'round' } } },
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

/** Where React renders into a cell: a connection behind its line, a shape where the library does. */
const portalSelector: PortalSelector = ({ model }) => (model.isLink() ? FRAME_SELECTOR : undefined);

// The screen doesn't snap to the elements; they snap to it.
const canSnap = (view: { readonly model: { get: (key: string) => unknown } }) => {
    const data = view.model.get('data');
    return !isShapeData(data) || data.kind !== 'Screen';
};

/*
 * The paper of the minimap takes the default anchors of the canvas, not its anchors: the links at a side anchored by
 * the grid (`gridSide`) need them too.
 */
const MINIMAP_OPTIONS: NavigatorOptions = { paperOptions: { anchorNamespace: ANCHOR_NAMESPACE } };

// The elements in the minimap: plain blocks in one tone (in both color schemes).
const MINIMAP_ELEMENT_FILL = '#a7b0b8';
// The screen in the minimap: its area tinted this much of its color, its frame this wide.
const MINIMAP_SCREEN_TINT = '12%';
const MINIMAP_SCREEN_STROKE_WIDTH = 1.5;
// A connection without a width of its own in the minimap.
const MINIMAP_LINK_WIDTH = 1;
// The minimap sets the styles it returns and never clears them: a block hidden once (locked) is shown again so.
const SHOWN = { display: '' };

/**
 * The minimap: the elements as plain blocks, the screen as a tinted frame (what run mode shows), the locked ones (a
 * background) and the groups (no drawing) left out.
 */
const MINIMAP_STYLE: NavigatorElementStyleCallback<unknown> = ({ record }) => {
    if (!isShapeData(record.data)) {
        return { ...SHOWN, fill: MINIMAP_ELEMENT_FILL, stroke: 'none' };
    }
    if (record.data.locked === true || record.data.kind === 'Group') {
        return { display: 'none' };
    }
    if (record.data.kind === 'Screen') {
        return { ...SHOWN, fill: `color-mix(in srgb, var(--shape-screen) ${MINIMAP_SCREEN_TINT}, transparent)`, stroke: 'var(--shape-screen)', strokeWidth: MINIMAP_SCREEN_STROKE_WIDTH };
    }
    return { ...SHOWN, fill: MINIMAP_ELEMENT_FILL, stroke: 'none' };
};

/** A connection in the minimap: its line (a belt: the belt) in its color and width, scaled down with the diagram. */
const MINIMAP_LINK_STYLE: NavigatorLinkStyleCallback<unknown> = ({ model }) => {
    const selector = model.attr('belt') ? 'belt' : 'line';
    const stroke: unknown = model.attr([selector, 'stroke']);
    const strokeWidth: unknown = model.attr([selector, 'strokeWidth']);
    return {
        stroke: typeof stroke === 'string' ? stroke : MINIMAP_ELEMENT_FILL,
        strokeWidth: typeof strokeWidth === 'number' ? strokeWidth : MINIMAP_LINK_WIDTH,
        // The library draws the links of the minimap 1px wide at any zoom: a pipe is as wide as on the canvas, scaled.
        vectorEffect: 'none',
    };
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
 * Fits the view when a diagram is opened and when the mode changes, once it is rendered: in run mode a screen fills
 * the window (what the operator sees), otherwise the whole diagram. The screen shown is the whole canvas: the cells
 * clipped to it, fitted again when the canvas is resized (nothing pans nor zooms it, see `SCREEN_INTERACTIONS`).
 */
function FitView({ version, isRunning, isScreenShown }: FitViewProps) {
    const { paperScroller, zoomToFit } = usePaperScroller(PAPER_ID);
    const { paper } = usePaper(PAPER_ID);
    const { graph } = useGraph();
    const fitted = useRef('');
    const fit = () => {
        const key = `${version} ${isRunning}`;
        if (fitted.current === key || !paperScroller) {
            return;
        }
        fitted.current = key;
        if (graph.getCells().length === 0) {
            return;
        }
        const screen = isRunning ? screenOf(graph) : undefined;
        if (screen) {
            paperScroller.zoomToRect(screen.getBBox(), screenFitOptions());
            return;
        }
        zoomToFit(isRunning ? RUN_FIT_OPTIONS : FIT_OPTIONS);
    };
    useOnPaperEvents(PAPER_ID, {
        'render:done': fit,
        // A pinch of a trackpad (a wheel with Ctrl) is the canvas's: with the screen shown it zooms nothing - not the
        // page either (the paper keeps a pinch from the page only for a listener of it).
        'paper:pinch': () => {},
        'paper:pan': (event) => {
            if (isScreenShown) {
                event.preventDefault();
            }
        },
    });
    // After the layout of the commit (the panels shown or hidden resize the canvas): zooming then also updates the
    // scroller's React state outside of React's render.
    useEffect(() => {
        const frame = requestAnimationFrame(fit);
        return () => cancelAnimationFrame(frame);
    });
    useEffect(() => {
        const screen = isScreenShown ? screenOf(graph) : undefined;
        if (!screen || !paper || !paperScroller) {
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
                                portalSelector={portalSelector}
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
                        {hasMinimap && !isRunning && (
                            <div className="scada-minimap absolute right-4 bottom-4 z-20 overflow-hidden rounded-lg border border-rule shadow-[var(--shadow-panel)]">
                                <Navigator paper={PAPER_ID} elementStyle={MINIMAP_STYLE} linkStyle={MINIMAP_LINK_STYLE} options={MINIMAP_OPTIONS} className="h-[150px] w-[220px]" aria-label="Minimap" />
                            </div>
                        )}
                    </div>
                </HoveredCellProvider>
            </LockedCellsContext>
        </SurfaceDefsContext>
    );
}
