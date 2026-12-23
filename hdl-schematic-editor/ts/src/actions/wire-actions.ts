import { Edge, HdlNode, Junction, Trunk } from '../diagram/models';
import { Attribute } from '../diagram/const';
import { getLinkRoute } from '../diagram/data/manipulation';

import type { dia } from '@joint/plus';
import type { App } from '../app';

/**
 * Updates the width of all wires and junctions based on the widths of the connected ports.
 */
export function updateWires(app: App) {
    const { graph } = app;

    graph.getLinks().forEach((link) => {
        if (!(link instanceof Edge)) return;
        const sourceWidth = getNetWidth(graph, link.getNetSource());
        if (sourceWidth === null) return;
        // A trunk ends at a junction (the net continues with the wires of the junction)
        const target = link.getTargetElement();
        const targetWidth = (target instanceof HdlNode) ? target.getPortWidth(link.target().port as string) : sourceWidth;
        link.setBusWidth(sourceWidth, sourceWidth !== targetWidth);
    });

    graph.getElements().forEach((element) => {
        if (!(element instanceof Junction)) return;
        const width = getNetWidth(graph, element.get(Attribute.NetSource));
        if (width !== null) element.setBusWidth(width);
    });
}

/**
 * Updates the position of the bus width label (one per net) depending on the wire routes.
 * The label is drawn by the trunk of the net, or by its first wire if the net has a single wire.
 */
export function updateWireGeometry(app: App) {
    getNets(app).forEach((edges) => {
        const labelEdge = edges.find(edge => edge instanceof Trunk) || edges[0];
        edges.forEach((edge) => {
            edge.updateBusLabelPosition(edge === labelEdge ? getLinkRoute(edge).points : null);
        });
    });
}

/**
 * Get all wires driven by the same output port as the given wire (the net),
 * including the trunk of the net.
 */
export function getNetEdges(app: App, edge: Edge): Edge[] {
    const { graph } = app;

    const { id, port } = edge.getNetSource();
    const source = id ? graph.getCell(id) : null;
    if (!source) return [edge];
    const edges: Edge[] = [];
    graph.getConnectedLinks(source, { outbound: true }).forEach(link => {
        if (!(link instanceof Edge) || link.source().port !== port) return;
        edges.push(link);
        if (link instanceof Trunk) {
            // The wires of the net start at the junction
            const junction = link.getTargetElement();
            if (!junction) return;
            graph.getConnectedLinks(junction, { outbound: true }).forEach((junctionLink) => {
                if (junctionLink instanceof Edge) edges.push(junctionLink);
            });
        }
    });
    return edges;
}

/**
 * Get the wires of the net which are part of the diagram data (i.e. without the trunk).
 */
export function getNetDataEdges(app: App, edge: Edge): Edge[] {
    return getNetEdges(app, edge).filter(netEdge => !(netEdge instanceof Trunk));
}

/**
 * Group the wires by their source port (the nets).
 */
function getNets(app: App): Edge[][] {
    const { graph } = app;

    const nets = new Map<string, Edge[]>();
    graph.getLinks().forEach((link) => {
        if (!(link instanceof Edge)) return;
        const { id, port } = link.getNetSource();
        if (!id || !link.getTargetElement()) return;
        const key = `${id}/${port}`;
        if (!nets.has(key)) nets.set(key, []);
        nets.get(key)!.push(link);
    });
    return Array.from(nets.values());
}

/**
 * Get the width (in bits) of the output port driving a net (`null` if unknown).
 */
function getNetWidth(graph: dia.Graph, netSource: dia.Link.EndJSON | undefined): number | null {
    const source = netSource?.id ? graph.getCell(netSource.id) : null;
    if (!(source instanceof HdlNode) || !netSource?.port) return null;
    return source.getPortWidth(netSource.port);
}
