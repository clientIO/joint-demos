import { g } from '@joint/core';
import { DirectedGraph } from '@joint/layout-directed-graph';

import type { dia } from '@joint/core';

export interface RankedLayoutOptions {
    rankSep?: number;
    nodeSep?: number;
    // The room for a rank without elements (added to `rankSep`).
    emptyRankSize?: number;
    // Keep room in every rank a link jumps over, and route the link through it.
    jumpLinkRoom?: boolean;
}

export function getRank(element: dia.Element): number {
    return element.get('rank');
}

// The number of ranks from the source to the target of the link (negative for a backward link).
export function getRankSpan(link: dia.Link): number {
    const source = link.getSourceElement();
    const target = link.getTargetElement();
    if (!source || !target) {
        return 0;
    }
    return getRank(target) - getRank(source);
}

// The ranks that have elements, in ascending order.
function getUsedRanks(graph: dia.Graph): number[] {
    const ranks = new Set(graph.getElements().map(getRank));
    return Array.from(ranks).sort((a, b) => a - b);
}

// A link that jumps over a rank with elements (in either direction).
// A link over empty ranks only connects two neighboring columns.
function isJumpLink(link: dia.Link, usedRanks: number[]): boolean {
    const source = link.getSourceElement();
    const target = link.getTargetElement();
    if (!source || !target) {
        return false;
    }
    return Math.abs(usedRanks.indexOf(getRank(target)) - usedRanks.indexOf(getRank(source))) > 1;
}

// Lays the elements out left to right, each in the column of its rank.
// The `fixed` ranker takes the rank of every element from `exportElement()`. The layout orders
// the elements within the ranks (fewer crossings, linked elements next to each other) and
// positions them (source and target aligned where possible).
// Returns the ranks of the layout (the empty ones included) with their extent along the x axis.
export function layoutRanked(graph: dia.Graph, options: RankedLayoutOptions = {}): DirectedGraph.Rank[] {
    const { rankSep = 120, nodeSep = 30, emptyRankSize = 0, jumpLinkRoom = false } = options;
    // Without room for them, links that jump over ranks with elements are left out of the layout
    // and drawn as a plain curve from their source to their target.
    const usedRanks = getUsedRanks(graph);
    const jumpLinks = graph.getLinks().filter((link) => isJumpLink(link, usedRanks));
    jumpLinks.forEach((link) => link.vertices([]));
    const cells = jumpLinkRoom
        ? graph.getCells()
        : graph.getCells().filter((cell) => !jumpLinks.includes(cell as dia.Link));
    const { ranks } = DirectedGraph.layout(cells, {
        rankDir: 'LR',
        ranker: 'fixed',
        rankSep,
        nodeSep,
        emptyRankSize,
        exportElement: (element) => ({ ...element.size(), rank: getRank(element) }),
        // Links between neighboring columns are drawn as a plain curve;
        // links that jump over ranks pass through the room the layout keeps for them.
        setVertices: (link: dia.Link, points: dia.Point[]) => {
            if (!isJumpLink(link, usedRanks)) {
                return;
            }
            const polyline = new g.Polyline(points);
            polyline.simplify({ threshold: 0.001 });
            link.vertices(polyline.points.slice(1, -1).map((point) => point.toJSON()));
        }
    });
    return ranks;
}

// Post-process: keeps the order the layout gave the elements of each rank, but spaces them
// evenly so that the middle of each rank is the middle of the diagram.
// The link vertices from the layout no longer fit and are removed.
export function centerRanks(graph: dia.Graph, nodeSep = 30) {
    const elements = graph.getElements();
    const bbox = graph.getCellsBBox(elements);
    if (!bbox) {
        return;
    }
    const middle = bbox.center().y;
    const ranks = new Map<number, dia.Element[]>();
    elements.forEach((element) => {
        const rank = getRank(element);
        const rankElements = ranks.get(rank);
        if (rankElements) {
            rankElements.push(element);
        } else {
            ranks.set(rank, [element]);
        }
    });
    ranks.forEach((rankElements) => {
        rankElements.sort((a, b) => a.position().y - b.position().y);
        const step = Math.max(...rankElements.map((element) => element.size().height)) + nodeSep;
        const firstCenter = middle - step * (rankElements.length - 1) / 2;
        rankElements.forEach((element, index) => {
            const { x } = element.position();
            const { height } = element.size();
            element.position(x, firstCenter + index * step - height / 2);
        });
    });
    graph.getLinks().forEach((link) => link.vertices([]));
}
