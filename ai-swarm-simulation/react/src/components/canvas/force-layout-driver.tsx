import { useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useGraph, useOnPaperEvents, usePaperScroller, usePaperScrollerViewport, useSelection, type CellId, type GraphApi } from '@joint/react-plus';
import { ForceSimulation } from '@/features/graph/force-simulation';
import { GRAVITY_CENTER } from '@/features/graph/cells';
import { mutedLabelIds } from '@/features/graph/label-declutter';
import { setHoveredLink } from '@/features/graph/hovered-link';
import { FAR_ZOOM } from './level-of-detail-context';
import { cellsSelectors } from '@/store/cells-slice';
import { store } from '@/store/store';
import type { EntityCell, RelationCell } from '@/features/model';
import { useAppSelector } from '@/store/store';

/** A zoom gesture is decluttered once it stops. */
const DECLUTTER_DELAY_MS = 150;
/** Names never grow past this on screen when zoomed out (index.css `.entity-label`). */
const MAX_LABEL_SCALE = 22 / 12;
/** Writes that stay off the undo stack. */
const TRANSIENT = { skipHistory: true } as const;

/**
 * Mutes the names that would overlap a more influential one (they show again on
 * hover or selection). Names are drawn at 12px on screen, so in graph units they
 * grow as the zoom shrinks, up to the CSS cap.
 */
function declutterLabels(graphApi: GraphApi<EntityCell, RelationCell>, zoom: number): void {
    // Zoomed out, nodes draw no names (level of detail): nothing to declutter, nothing to write.
    if (zoom < FAR_ZOOM) return;
    const fontScale = Math.min(MAX_LABEL_SCALE, Math.max(1, 1 / zoom));
    const elements = cellsSelectors.selectAll(store.getState().cells).flatMap((cell) => (cell.type === 'element' ? [cell] : []));
    const muted = mutedLabelIds(elements.map((cell) => ({ id: String(cell.id), name: cell.data.name, influence: cell.data.influence, x: cell.position?.x ?? 0, y: cell.position?.y ?? 0, diameter: cell.size?.width ?? 0 })), fontScale);
    const changed = elements.filter((cell) => Boolean(cell.data.isLabelMuted) !== muted.has(String(cell.id)));
    if (changed.length === 0) return;
    graphApi.transaction(() => {
        for (const cell of changed) graphApi.setCellData(cell.id, (previous) => ({ ...previous, isLabelMuted: muted.has(String(cell.id)) }), TRANSIENT);
    });
}


/**
 * Renders nothing; owns the animated force layout of the graph. Dragging a node
 * pins it to the pointer so its neighbours follow. The camera only pans to keep
 * a new or restored world in view; zoom and fit stay with the user.
 */
export function ForceLayoutDriver() {
    const graphApi = useGraph<EntityCell, RelationCell>();
    const { graph } = graphApi;
    const zoom = usePaperScrollerViewport((viewport) => viewport.zoom);
    const zoomRef = useRef(zoom);
    // The settle callback lives as long as the simulation; it reads the latest graph API and zoom.
    const onSettled = useEffectEvent(() => declutterLabels(graphApi, zoomRef.current));
    const { paperScroller } = usePaperScroller();
    const simulationRef = useRef<ForceSimulation | null>(null);

    // Names counter-scale with the zoom, so a zoom changes which ones fit: declutter again once it stops.
    useLayoutEffect(() => {
        zoomRef.current = zoom;
        const timer = setTimeout(() => declutterLabels(graphApi, zoom), DECLUTTER_DELAY_MS);
        return () => clearTimeout(timer);
    }, [zoom, graphApi]);

    // The camera never zooms on its own: fitting and zooming are the user's (the zoom controls).
    // It only pans, so a new world grows in view and a restored one lands in view.
    const isMappingNewWorld = useAppSelector((state) => state.simulation.phase === 'extracting');
    useLayoutEffect(() => {
        if (isMappingNewWorld) paperScroller?.center(GRAVITY_CENTER.x, GRAVITY_CENTER.y);
    }, [isMappingNewWorld, paperScroller]);
    const centerRestoredWorld = useEffectEvent(() => paperScroller?.centerContent({ useModelGeometry: true }));

    useLayoutEffect(() => {
        const simulation = new ForceSimulation(graph, GRAVITY_CENTER, () => onSettled());
        simulationRef.current = simulation;
        let frame = 0;
        const onReset = () => {
            if (graph.getElements().length === 0) return;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => centerRestoredWorld());
        };
        graph.on('reset', onReset);
        return () => {
            cancelAnimationFrame(frame);
            graph.off('reset', onReset);
            simulation.dispose();
            simulationRef.current = null;
        };
    }, [graph]);

    const dragging = useRef(false);
    const { collection } = useSelection();
    /** A selected node drags the whole selection with it (the Selection feature moves them); otherwise it moves alone. */
    const draggedIds = (id: CellId): CellId[] => (collection.has(id) ? collection.filter((cell) => cell.isElement()).map((cell) => cell.id) : [id]);

    useOnPaperEvents({
        onLinkMouseEnter: ({ model }) => setHoveredLink(String(model.id)),
        onLinkMouseLeave: () => setHoveredLink(null),
        onElementPointerMove: ({ model }) => {
            if (dragging.current) {
                simulationRef.current?.dragMove();
                return;
            }
            dragging.current = true;
            simulationRef.current?.dragStart(draggedIds(model.id));
        },
        onElementPointerUp: () => {
            if (!dragging.current) return;
            dragging.current = false;
            simulationRef.current?.dragEnd();
        },
    });

    return null;
}
