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

/** Up to this many nodes links keep their full length; a bigger world draws them shorter (by √(this / nodes)) so it still frames at a readable zoom. */
const COMPACT_ABOVE_NODES = 40;

/**
 * `ForceDirected` with a rest length that can change while it runs. The
 * length also scales the repulsion (∝ length² / distance²), so shortening only
 * the links would leave a big world pushing itself apart at full strength.
 */
class ResizableForceDirected extends layout.ForceDirected {
    /** While set, steps only compute: the graph is written by `writePositions`. */
    private isWriteDeferred = false;

    deferWrites(isDeferred: boolean): void {
        this.isWriteDeferred = isDeferred;
    }

    protected applyModelChanges(): void {
        if (!this.isWriteDeferred) super.applyModelChanges();
    }

    /** Writes every element's computed position to the graph. */
    writePositions(): void {
        super.applyModelChanges();
    }

    /**
     * Integrates as usual, then caps how far a node moves in one step and how
     * fast it goes. Discs that overlap (a dense star forming: an organisation
     * with hundreds of members) get a repulsion of up to linkDistance² × charge
     * and a collision force that ignores the temperature; the integration adds
     * both straight to the position, and uncapped they compound until positions
     * run off to infinity.
     */
    protected applyForces(dt: number): void {
        const before = new Map<dia.Cell.ID, dia.Point>();
        for (const [id, data] of this.elementData) before.set(id, { x: data.p.x, y: data.p.y });
        super.applyForces(dt);
        const maxSpeed = MAX_STEP / dt;
        for (const [id, data] of this.elementData) {
            const start = before.get(id);
            if (!start) continue;
            const dx = data.p.x - start.x;
            const dy = data.p.y - start.y;
            const step = Math.hypot(dx, dy);
            if (!Number.isFinite(step)) {
                data.p = start;
                data.v = { x: 0, y: 0 };
                continue;
            }
            if (step > MAX_STEP) data.p = { x: start.x + (dx / step) * MAX_STEP, y: start.y + (dy / step) * MAX_STEP };
            const speed = Math.hypot(data.v.x, data.v.y);
            if (speed > maxSpeed) data.v = { x: (data.v.x / speed) * maxSpeed, y: (data.v.y / speed) * maxSpeed };
        }
    }

    /**
     * Adapts the layout to the world's size: a big world cools in fewer steps
     * (one step costs more, so the wall time stays bounded) and, past a few
     * hundred nodes, drops the disc-collision force, the costliest part of a
     * step. Collisions are not turned back on for this layout: elements added
     * meanwhile have no collision radius (a reset builds a fresh layout).
     */
    tuneForSize(count: number): void {
        const steps = Math.max(MIN_COOLING_STEPS, Math.min(BASE_COOLING_STEPS, Math.round((BASE_COOLING_STEPS * COOLING_BASE_NODES) / Math.max(1, count))));
        this.deltaT = (FORCE_OPTIONS.tMin / GROWTH_HEAT) ** (1 / steps);
        if (count > NO_COLLISIONS_ABOVE_NODES) this.useRadialForce = false;
    }

    /** Recomputes link bias and node weights once, after any number of `addLink(link, false)` calls. */
    recalculateBias(): void {
        this.calculateBias();
    }

    /** Current temperature (0..1): how much the layout still moves. */
    get temperature(): number {
        return this.t;
    }

    setLinkDistance(distance: number): void {
        this.linkDistance = distance;
        for (const data of this.linkData.values()) data.distance = distance;
    }
}

/** Farthest a node may move in one layout step, in graph units (about half a disc). */
const MAX_STEP = 24;
/** Ties never get shorter than this, so ends do not pull their discs into each other (MAX_DIAMETER is 92). */
const MIN_LINK_DISTANCE = 96;

/** Steps a reheated layout takes to cool (deltaT 0.975 from 0.5 to tMin) up to COOLING_BASE_NODES nodes; fewer for bigger worlds. */
const BASE_COOLING_STEPS = 190;
const COOLING_BASE_NODES = 200;
const MIN_COOLING_STEPS = 40;
/** Above this many nodes discs may overlap: nodes draw as plain dots when zoomed out that far anyway. */
const NO_COLLISIONS_ABOVE_NODES = 1000;

/** Graph batch name of the layout's position writes. */
const LAYOUT_BATCH = 'force-layout';
/** Nodes a frame's position write may carry before writes thin out: every write re-renders and re-paints the moved views. */
const NODES_PER_WRITE = 100;
const MAX_FRAMES_PER_WRITE = 12;

/**
 * How many layout steps run between two writes to the graph: every frame for a
 * small world, every few frames for a big one (the layout keeps computing in
 * between, so it converges just as fast; only the paint is thinned out).
 */
function framesPerWrite(elementCount: number): number {
    return Math.min(MAX_FRAMES_PER_WRITE, Math.max(1, Math.ceil(elementCount / NODES_PER_WRITE)));
}

/** Temperature a layout restarts with after a new element joins (0..1). */
const GROWTH_HEAT = 0.5;
/** Temperature after a reset: enough to settle a restored world, too little to rearrange it. */
const RESTORE_HEAT = 0.15;
/** Temperature after an element leaves: the gap closes without a shake. */
const SHRINK_HEAT = GROWTH_HEAT / 2;
/** Temperature after a tie joins an existing world (a reply between strangers): a nudge, not a shake. */
const TIE_HEAT = 0.12;
/**
 * Above this many nodes a new tie does not reheat at all: replies create ties
 * every few hundred milliseconds during a round, and a big world kept moving
 * repaints thousands of views per frame. The tie pulls at the next reheat.
 */
const QUIET_TIES_ABOVE_NODES = 150;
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
    private force: ResizableForceDirected;
    private frame = 0;
    /** Elements held by a drag: their positions come from the graph, not the layout. */
    private readonly pinned = new Set<dia.Cell.ID>();
    private isRunning = false;
    private isDisposed = false;
    private readonly onSettle: (() => void) | undefined;
    private linkDistance: number = FORCE_OPTIONS.linkDistance;
    private elementCount = 0;
    /** Ties were added without recomputing weights (one pass over all ties per added tie is quadratic). */
    private isBiasStale = false;
    private stepCount = 0;

    constructor(graph: dia.Graph, center: dia.Point, onSettle?: () => void) {
        this.graph = graph;
        this.center = center;
        this.onSettle = onSettle;
        this.force = this.createForce();
        this.elementCount = graph.getElements().length;
        this.fitLinkDistance();
        graph.on('add', this.handleAdd, this);
        graph.on('remove', this.handleRemove, this);
        graph.on('reset', this.handleReset, this);
    }

    /** True while the layout is still moving (it calls `onSettle` when it stops). */
    get isAnimating(): boolean {
        return this.isRunning;
    }

    /**
     * Re-heats the simulation and animates until it converges. Never cools a
     * layout that is already hotter: a world growing by hundreds of nodes would
     * otherwise be reset to the same heat on every arrival and never settle.
     */
    reheat(heat: number = GROWTH_HEAT): void {
        if (this.isDisposed) return;
        if (!this.isRunning || this.force.temperature < heat) this.force.restart(heat);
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

    private createForce(): ResizableForceDirected {
        const force = new ResizableForceDirected({ ...FORCE_OPTIONS, graph: this.graph, gravityCenter: this.center });
        force.deferWrites(true);
        return force;
    }

    /** One batch per write: the React store and the paper see one commit, not one per element. */
    private writePositions(): void {
        this.graph.startBatch(LAYOUT_BATCH);
        this.force.writePositions();
        this.graph.stopBatch(LAYOUT_BATCH);
    }

    private animate(): void {
        if (this.isRunning || this.isDisposed) return;
        this.isRunning = true;
        const step = () => {
            if (this.isDisposed) return;
            this.syncPinned();
            if (this.isBiasStale) {
                this.isBiasStale = false;
                this.force.recalculateBias();
            }
            this.force.step();
            this.stepCount += 1;
            const hasConverged = this.force.hasConverged();
            // A drag is followed every frame; otherwise a big world is written every few frames.
            if (hasConverged || this.pinned.size > 0 || this.stepCount % framesPerWrite(this.elementCount) === 0) this.writePositions();
            if (hasConverged) {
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
            this.elementCount += 1;
            this.fitLinkDistance();
            this.reheat();
        } else if (cell.isLink() && cell.getSourceElement() && cell.getTargetElement()) {
            // `addLink` needs both ends registered; a link added in the same batch
            // as its element arrives after it, so this ordering holds. Weights are
            // recomputed once before the next step, not for every added tie.
            this.force.addLink(cell, false);
            this.isBiasStale = true;
            if (this.elementCount <= QUIET_TIES_ABOVE_NODES) this.reheat(TIE_HEAT);
        }
    }

    /** Shortens (or restores) the rest length as the world grows or shrinks; new links take the current one. */
    private fitLinkDistance(): void {
        const count = Math.max(1, this.elementCount);
        this.force.tuneForSize(count);
        const distance = Math.max(MIN_LINK_DISTANCE, FORCE_OPTIONS.linkDistance * Math.min(1, Math.sqrt(COMPACT_ABOVE_NODES / count)));
        if (distance === this.linkDistance) return;
        this.linkDistance = distance;
        this.force.setLinkDistance(distance);
    }

    private handleRemove(cell: dia.Cell): void {
        if (cell.isElement()) {
            this.force.removeElement(cell.id);
            this.elementCount -= 1;
        } else {
            this.force.removeLink(cell.id);
        }
        this.fitLinkDistance();
        this.reheat(SHRINK_HEAT);
    }

    private handleReset(): void {
        // A wholesale reset (new story, or a saved world coming back) rebuilds the bookkeeping.
        // A restored world keeps its arrangement: it only settles, it is not shuffled again.
        this.force = this.createForce();
        this.elementCount = this.graph.getElements().length;
        this.linkDistance = FORCE_OPTIONS.linkDistance;
        this.fitLinkDistance();
        this.reheat(RESTORE_HEAT);
    }
}
