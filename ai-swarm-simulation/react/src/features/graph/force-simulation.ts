import { layout, util, type dia } from '@joint/plus';

/**
 * Tuning of the force simulation. `ForceDirected` has its own scale: the
 * defaults are linkStrength 200 / charge 10 / gravity 10, so d3-style values
 * (0.9, 80) make the springs powerless and the graph flings apart.
 */
const FORCE_OPTIONS = {
    linkDistance: 165,
    linkStrength: 120,
    charge: 60,
    gravity: 12,
    gravityType: 'graph',
    radialForceStrength: 220,
    linkBias: false,
    // Cool faster than the default (0.99) so a reheated graph settles in a
    // couple of seconds instead of ten; tMin leaves a little heat so a dragged
    // node keeps nudging its neighbours instead of freezing mid-gesture.
    deltaT: 0.975,
    tMin: 0.004,
} as const satisfies Omit<layout.ForceDirected.Options, 'graph'>;

/** Temperature a layout restarts with after a new element joins (0..1). */
const GROWTH_HEAT = 0.5;
/** Temperature after a reset: enough to settle a restored world, too little to rearrange it. */
const RESTORE_HEAT = 0.15;
/** Temperature after an element leaves: the gap closes without a shake. */
const SHRINK_HEAT = GROWTH_HEAT / 2;
/** Temperature while a node is being dragged: lower = calmer neighbours. */
const DRAG_HEAT = 0.35;

/**
 * Animated force-directed layout on a live `dia.Graph` (vanilla JointJS+
 * `layout.ForceDirected`, stepped once per animation frame as the docs
 * recommend). Elements that join the graph are picked up automatically; the
 * simulation re-heats and settles them next to their neighbours. Dragging an
 * element pins it for the gesture and lets the rest of the graph follow.
 */
export class ForceSimulation {
    private readonly graph: dia.Graph;
    private readonly center: dia.Point;
    private force: layout.ForceDirected;
    private frame = 0;
    /** Elements held by a drag: their positions come from the graph, not the layout. */
    private readonly pinned = new Set<dia.Cell.ID>();
    private isRunning = false;
    private isDisposed = false;
    private readonly onSettle: (() => void) | undefined;

    constructor(graph: dia.Graph, center: dia.Point, onSettle?: () => void) {
        this.graph = graph;
        this.center = center;
        this.onSettle = onSettle;
        this.force = this.createForce();
        graph.on('add', this.handleAdd, this);
        graph.on('remove', this.handleRemove, this);
        graph.on('reset', this.handleReset, this);
    }

    /** Re-heats the simulation and animates until it converges. */
    reheat(heat: number = GROWTH_HEAT): void {
        if (this.isDisposed) return;
        this.force.restart(heat);
        this.animate();
    }

    /**
     * Pins the dragged elements (one node, or every node of a multi-selection
     * moving together) for the gesture. Each step reads their positions back
     * from the graph, so whatever moves them (the pointer, the selection's group
     * move) wins and the rest of the graph follows. Pinning only the node under
     * the pointer made the simulation fight the selection over the others: jiggle.
     */
    dragStart(ids: readonly dia.Cell.ID[]): void {
        for (const id of ids) {
            if (!this.force.getElementData(id)) continue;
            this.pinned.add(id);
            this.force.changeElementData(id, { v: { x: 0, y: 0 }, fixed: true });
        }
        this.syncPinned();
        this.dragMove();
    }

    /** The pointer moved: keep the neighbours following. */
    dragMove(): void {
        this.force.restart(DRAG_HEAT);
        this.animate();
    }

    /** Releases the dragged elements; the graph settles around their new places. */
    dragEnd(): void {
        for (const id of this.pinned) {
            if (this.force.getElementData(id)) this.force.changeElementData(id, { fixed: false });
        }
        this.pinned.clear();
        this.dragMove();
    }

    /** Pinned elements are where the graph says they are (their centres, which is what the layout tracks). */
    private syncPinned(): void {
        for (const id of this.pinned) {
            const cell = this.graph.getCell(id);
            if (!cell?.isElement() || !this.force.getElementData(id)) continue;
            this.force.changeElementData(id, { p: cell.getBBox().center() });
        }
    }

    dispose(): void {
        this.isDisposed = true;
        util.cancelFrame(this.frame);
        this.isRunning = false;
        this.graph.off('add', this.handleAdd, this);
        this.graph.off('remove', this.handleRemove, this);
        this.graph.off('reset', this.handleReset, this);
    }

    private createForce(): layout.ForceDirected {
        return new layout.ForceDirected({ ...FORCE_OPTIONS, graph: this.graph, gravityCenter: this.center });
    }

    private animate(): void {
        if (this.isRunning || this.isDisposed) return;
        this.isRunning = true;
        const step = () => {
            if (this.isDisposed) return;
            this.syncPinned();
            this.force.step();
            if (this.force.hasConverged()) {
                this.isRunning = false;
                this.onSettle?.();
                return;
            }
            this.frame = util.nextFrame(step);
        };
        this.frame = util.nextFrame(step);
    }

    private handleAdd(cell: dia.Cell): void {
        if (cell.isElement()) {
            this.force.addElement(cell);
        } else if (cell.isLink() && cell.getSourceElement() && cell.getTargetElement()) {
            // `addLink` needs both ends registered; a link added in the same batch
            // as its element arrives after it, so this ordering holds.
            this.force.addLink(cell);
        } else {
            return;
        }
        this.reheat();
    }

    private handleRemove(cell: dia.Cell): void {
        if (cell.isElement()) this.force.removeElement(cell.id);
        else this.force.removeLink(cell.id);
        this.reheat(SHRINK_HEAT);
    }

    private handleReset(): void {
        // A wholesale reset (new story, or a saved world coming back) rebuilds the bookkeeping.
        // A restored world keeps its arrangement: it only settles, it is not shuffled again.
        this.force = this.createForce();
        this.reheat(RESTORE_HEAT);
    }
}
