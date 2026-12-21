import { useLayoutEffect, useRef } from 'react';
import { useGraph, useOnPaperEvents, usePaperScroller, useSelection } from '@joint/react-plus';
import type { dia } from '@joint/plus';
import { ForceSimulation } from '@/features/graph/force-simulation';
import { GRAVITY_CENTER } from '@/features/graph/cells';
import { useAppSelector } from '@/store/store';

const FIT_OPTIONS = { useModelGeometry: true, maxScale: 1.1, contentMargin: 96 } as const;
/** While the world is being built the camera re-fits on this cadence; the layout rarely fully settles between arrivals. */
const GROW_FIT_INTERVAL_MS = 500;

/**
 * Renders nothing; owns the animated force layout of the graph. Dragging a node
 * pins it to the pointer so its neighbours follow; while the world is still
 * being built the camera keeps the whole graph in view after each settle.
 */
export function ForceLayoutDriver() {
    const { graph } = useGraph();
    const { zoomToFit } = usePaperScroller();
    const simulationRef = useRef<ForceSimulation | null>(null);
    const isGrowing = useAppSelector((state) => state.simulation.phase === 'extracting' || state.simulation.phase === 'casting');
    // Read by the simulation's settle callback; written in an effect, never during render.
    const shouldFitRef = useRef(isGrowing);

    const wasGrowingRef = useRef(false);
    useLayoutEffect(() => {
        shouldFitRef.current = isGrowing;
        // One last fit when growth ends, so the finished world is framed (never from a cleanup: the scroller may be gone).
        if (!isGrowing && wasGrowingRef.current) zoomToFit(FIT_OPTIONS);
        wasGrowingRef.current = isGrowing;
        if (!isGrowing) return;
        const timer = setInterval(() => zoomToFit(FIT_OPTIONS), GROW_FIT_INTERVAL_MS);
        return () => clearInterval(timer);
    }, [isGrowing, zoomToFit]);

    // A whole world arriving at once (restored or opened from a file) is framed as soon as it lands
    // and again once it settles: with virtual rendering, anything left outside the view is not drawn.
    const shouldFitAfterResetRef = useRef(false);
    useLayoutEffect(() => {
        const simulation = new ForceSimulation(graph, GRAVITY_CENTER, () => {
            if (!shouldFitRef.current && !shouldFitAfterResetRef.current) return;
            shouldFitAfterResetRef.current = false;
            zoomToFit(FIT_OPTIONS);
        });
        simulationRef.current = simulation;
        let frame = 0;
        const onReset = () => {
            if (graph.getElements().length === 0) return;
            shouldFitAfterResetRef.current = true;
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => zoomToFit(FIT_OPTIONS));
        };
        graph.on('reset', onReset);
        return () => {
            cancelAnimationFrame(frame);
            graph.off('reset', onReset);
            simulation.dispose();
            simulationRef.current = null;
        };
    }, [graph, zoomToFit]);

    const dragging = useRef(false);
    const { collection } = useSelection();
    /** A selected node drags the whole selection with it (the Selection feature moves them); otherwise it moves alone. */
    const draggedIds = (model: dia.Element): dia.Cell.ID[] => (collection.has(model) ? collection.filter((cell) => cell.isElement()).map((cell) => cell.id) : [model.id]);

    useOnPaperEvents({
        onElementPointerMove: ({ model }) => {
            if (dragging.current) {
                simulationRef.current?.dragMove();
                return;
            }
            dragging.current = true;
            simulationRef.current?.dragStart(draggedIds(model));
        },
        onElementPointerUp: () => {
            if (!dragging.current) return;
            dragging.current = false;
            simulationRef.current?.dragEnd();
        },
    });

    return null;
}
