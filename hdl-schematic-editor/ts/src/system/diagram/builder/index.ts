import { g } from '@joint/plus';
import { layoutCells } from './layouts/elk-layout';
import { extractGraphCells, setNodeAttribute, isNodeJSON } from './utils';
import { setCustomPosition } from '../custom-positions';
import { extractNodesIds } from '../data/utils';
import { SystemEdge, SystemJunction, SystemObstacle, SystemTrunk } from '../models';
import { Attribute } from '../const';
import { runAfterLayout } from '../../../diagram/utils';

import type { dia } from '@joint/plus';
import type { BuildNode, BuildDiagramOptions } from './types';
import type { SystemNode } from '../models';
import type { SystemDiagramJSON, SystemTypedNodeData } from '../types';

export * from './types';

const ZIndex = {
    Edge: 0,
    Node: 1,
    Junction: 2,
};

export async function buildDiagram(data: SystemDiagramJSON, graph: dia.Graph, options: BuildDiagramOptions = {}) {
    const {
        // By default the data node is used as-is to create the model.
        buildNode = (node) => node as dia.Graph.CellInit,
        disableOptimalOrderHeuristic = true,
        autoLayout = true,
    } = options;
    updateGraph(graph, data, buildNode);
    // Without the automatic layout, the nodes keep the positions stored in the data
    if (!autoLayout) return;
    await layoutGraph(graph, disableOptimalOrderHeuristic, extractNodesIds(data));
}

function updateGraph(graph: dia.Graph, json: SystemDiagramJSON, buildNode: BuildNode) {

    const nodes: dia.Graph.CellInit[] = [];
    const edges: dia.Graph.CellInit[] = [];
    const junctions: dia.Graph.CellInit[] = [];
    const junctionIds = new Set<string>();

    const nodeIds = extractNodesIds(json);

    nodeIds.forEach(sourceId => {
        // node should always exist in the JSON
        const nodeJSON = json[sourceId];
        const nodeType = nodeJSON.type;

        const node = buildNode(nodeJSON as SystemTypedNodeData, sourceId.toString());
        // Ensure the node has the ID attribute set
        setNodeAttribute(node, 'id', sourceId);
        if (isNodeJSON(node)) {
            const nodeModel = graph.getCell(sourceId);
            if (nodeModel && nodeModel.get('type') !== nodeType) {
                // Currently, if node JSON, is replaced with a cell of a different type,
                // we need to remove it to avoid issue with attributes incompatible with the new type.
                graph.removeCell(nodeModel, { replace: true });
            }
            if (!('z' in node)) {
                // Temporary workaround for a JointJS z-index behavior.
                // When creating a cell from JSON without a 'z' property,
                // JointJS assigns one automatically, overriding the model's default 'z' value.
                const defaults = graph.getTypeDefaults(nodeType!);
                node.z = defaults.z ?? ZIndex.Node;
            }
        }

        nodes.push(node as dia.Graph.CellInit);
    });

    nodeIds.forEach(sourceId => {
        const nodeJSON = json[sourceId];
        const targets = (nodeJSON.to || []).filter(target => target.id);
        // The number of edges of each source port
        const portEdgeCounts = new Map<string | undefined, number>();
        targets.forEach(({ sourcePortId }) => {
            portEdgeCounts.set(sourcePortId, (portEdgeCounts.get(sourcePortId) ?? 0) + 1);
        });
        targets.forEach((target, sourceIndex) => {
            const targetId = target.id!;
            const { sourcePortId } = target;
            const netSource = {
                id: sourceId,
                port: sourcePortId
            };

            let source: dia.Link.EndJSON = netSource;
            if (portEdgeCounts.get(sourcePortId)! > 1) {
                // The edges of a port with several edges split at a junction.
                // The port is connected to the junction by a trunk.
                const junctionId = getJunctionId(sourceId, sourcePortId);
                if (!junctionIds.has(junctionId)) {
                    junctionIds.add(junctionId);
                    junctions.push({
                        id: junctionId,
                        type: SystemJunction.type,
                        z: ZIndex.Junction,
                        [Attribute.NetSource]: netSource,
                    });
                    edges.push({
                        id: `${junctionId}-trunk`,
                        type: SystemTrunk.type,
                        z: ZIndex.Edge,
                        [Attribute.SourceIndex]: sourceIndex,
                        [Attribute.NetSource]: netSource,
                        source: netSource,
                        target: { id: junctionId }
                    });
                }
                source = { id: junctionId };
            }

            const edgeJSON: dia.Graph.CellInit = {
                ...target,
                z: ZIndex.Edge,
                type: SystemEdge.type,
                [Attribute.SourceIndex]: sourceIndex,
                [Attribute.NetSource]: netSource,
                id: `${sourceId}${sourcePortId ? '_' + sourcePortId : ''}-${targetId}${target.targetPortId ? '_' + target.targetPortId : ''}`,
                source,
                target: {
                    id: targetId,
                    port: target.targetPortId
                }
            };

            edges.push(edgeJSON);
        });
    });

    // The junctions which are not in the graph yet (they are placed once they are connected)
    const newJunctionIds = junctions.filter(junction => !graph.getCell(junction.id!)).map(junction => junction.id!);

    // The obstacles of the nodes are kept, they're updated once the nodes are
    const nodeIdSet = new Set(nodeIds.map(String));
    const obstacles = graph.getElements().filter(element => SystemObstacle.isObstacle(element) && nodeIdSet.has(String(element.get('parent'))));

    graph.syncCells([
        ...nodes,
        ...junctions,
        ...obstacles,
        ...edges,
    ], { remove: true });

    newJunctionIds.forEach((id) => placeJunction(graph, graph.getCell(id) as SystemJunction));
    nodeIds.forEach((id) => updateObstacle(graph, graph.getCell(id) as SystemNode));
}

/**
 * The label of a node is drawn outside of the node: the label area is an obstacle for the wires
 * (see `SystemObstacle`), embedded in the node so it moves with it.
 */
function updateObstacle(graph: dia.Graph, node: SystemNode) {
    let obstacle = graph.getCell(`${node.id}~obstacle`) as SystemObstacle | undefined;
    // A node replaced by a node of another type lost its embedded obstacle
    if (obstacle && !node.getEmbeddedCells().includes(obstacle)) {
        obstacle.remove();
        obstacle = undefined;
    }
    const [rect] = node.getLabelsRelativeRects();
    if (!rect) {
        obstacle?.remove();
        return;
    }
    const bbox = new g.Rect(rect).offset(node.position());
    if (obstacle) {
        obstacle.set({ position: bbox.topLeft().toJSON(), size: { width: bbox.width, height: bbox.height }});
        return;
    }
    obstacle = new SystemObstacle({ id: `${node.id}~obstacle`, position: bbox.topLeft().toJSON(), size: { width: bbox.width, height: bbox.height }});
    graph.addCell(obstacle);
    node.embed(obstacle);
}

function getJunctionId(sourceId: dia.Cell.ID, sourcePortId?: string): string {
    return `${sourceId}${sourcePortId ? '_' + sourcePortId : ''}~junction`;
}

/**
 * The distance a new junction is kept from the elements. The router can't route
 * around an element from a point inside the space it keeps around the element.
 */
const JUNCTION_CLEARANCE = 20;

/**
 * Places a new junction where its links would meet: the coordinate-wise median of the link ends
 * (the point with the shortest total orthogonal distance to them). If the point is too close
 * to an element, the junction is placed in front of the port driving the net instead.
 * The avoid router then moves the junction to the position it recommends.
 */
function placeJunction(graph: dia.Graph, junction: SystemJunction) {
    const ends = graph.getConnectedLinks(junction).map((link) => {
        return (link.source().id === junction.id) ? link.target() : link.source();
    });
    const points = ends.map(end => getEndPoint(graph, end)).filter(point => point !== null);
    if (points.length === 0) return;
    const median = (values: number[]) => {
        const sorted = values.sort((a, b) => a - b);
        const middle = Math.floor(sorted.length / 2);
        return (sorted.length % 2) ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
    };
    let position = new g.Point(median(points.map(p => p.x)), median(points.map(p => p.y)));
    if (isNearElement(graph, position, junction)) {
        position = getPortExitPoint(graph, junction.get(Attribute.NetSource)) ?? position;
    }
    junction.position(position.x, position.y);
}

/**
 * Get the point a link end is attached to: the port center, or the element center.
 */
function getEndPoint(graph: dia.Graph, end: dia.Link.EndJSON): g.Point | null {
    const element = end.id ? graph.getCell(end.id) : null;
    if (!element?.isElement()) return null;
    return (end.port && element.hasPort(end.port)) ? element.getPortCenter(end.port) : element.getBBox().center();
}

/**
 * Get the point in front of the port (away from its element), at the junction clearance.
 */
function getPortExitPoint(graph: dia.Graph, end: dia.Link.EndJSON | undefined): g.Point | null {
    const element = end?.id ? graph.getCell(end.id) : null;
    if (!element?.isElement() || !end?.port || !element.hasPort(end.port)) return null;
    const portCenter = element.getPortCenter(end.port);
    const side = element.getBBox().sideNearestToPoint(portCenter);
    const offset = {
        left: { x: -1, y: 0 },
        right: { x: 1, y: 0 },
        top: { x: 0, y: -1 },
        bottom: { x: 0, y: 1 },
    }[side];
    return portCenter.offset(offset.x * JUNCTION_CLEARANCE, offset.y * JUNCTION_CLEARANCE);
}

function isNearElement(graph: dia.Graph, point: g.Point, junction: SystemJunction): boolean {
    const area = new g.Rect(point.x, point.y, 0, 0).inflate(JUNCTION_CLEARANCE);
    return graph.findElementsInArea(area).some(element => element !== junction && !SystemJunction.isJunction(element));
}

/**
 * Asynchronously layouts the graph using the ELK layout engine.
 */
export async function layoutGraph(
    graph: dia.Graph,
    disableOptimalOrderHeuristic: boolean,
    /**
     * The ids of the nodes in the data order (the layout depends on the order of the nodes).
     */
    nodeIds?: dia.Cell.ID[]
): Promise<void> {

    const {
        fixedNodes,
        ...cells
    } = extractGraphCells(graph, nodeIds);

    const setFixedPositions = () => {
        fixedNodes.forEach(node => setCustomPosition(graph, node));
    };

    // Set fixed node positions to ensure they
    // have the correct position set synchronously
    setFixedPositions();

    // Set the fixed positions after the layout is completed,
    // and reference nodes have been positioned.
    runAfterLayout(graph, setFixedPositions);

    await layoutCells(graph, cells, { disableOptimalOrderHeuristic });

    // The layout moves the nodes without their embedded obstacles
    graph.getElements().filter(SystemObstacle.isObstacle).forEach((obstacle) => {
        updateObstacle(graph, obstacle.getParentCell() as SystemNode);
    });
}
