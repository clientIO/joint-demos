import { dia, highlighters, shapes, V } from '@joint/core';
import { generate } from './generate';
import { centerRanks, getRank, getRankSpan, layoutRanked } from './layout';

import type { connectors } from '@joint/core';
import type { DirectedGraph } from '@joint/layout-directed-graph';
import type { ElementData, LinkData } from './generate';

import './styles.css';

const ELEMENT_WIDTH = 80;
const ELEMENT_HEIGHT = 36;
// The room for the rank headers at the top of the paper and their font size (in pixels on the screen).
const HEADER_HEIGHT = 36;
const HEADER_FONT_SIZE = 14;
// The room a header needs, in multiples of its font size.
const HEADER_EM_WIDTH = 5;
const PADDING = 40;
// The length of the arrowhead; links end this far from the target, the arrowhead fills the rest.
const MARKER_SIZE = 8;

const rankColors = ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#f4a261', '#e76f51'];
const rankLabelColors = ['#fff', '#fff', '#264653', '#264653', '#264653', '#fff'];

const graph = new dia.Graph({}, { cellNamespace: shapes });

const paper = new dia.Paper({
    el: document.getElementById('paper'),
    model: graph,
    cellViewNamespace: shapes,
    width: '100%',
    height: '100%',
    async: true,
    frozen: true,
    background: { color: '#f8fafc' },
    interactive: false,
    clickThreshold: 10,
    defaultAnchor: { name: 'midSide', args: { mode: 'horizontal' }},
    defaultConnectionPoint: { name: 'anchor' }
});

const seedInput = document.getElementById('seed') as HTMLInputElement;
const randomizeButton = document.getElementById('randomize') as HTMLButtonElement;
const rangeInputs = ['ranks', 'empty-ranks', 'empty-rank-size', 'elements', 'links', 'backward-links'].map((id) => {
    return document.getElementById(id) as HTMLInputElement;
});
const [ranksInput, emptyRanksInput, emptyRankSizeInput, elementsInput, linksInput, backwardLinksInput] = rangeInputs;
const jumpLinkRoomInput = document.getElementById('jump-link-room') as HTMLInputElement;
const centerRanksInput = document.getElementById('center-ranks') as HTMLInputElement;
const curvatureInput = document.getElementById('curvature') as HTMLInputElement;

// The curvature scales the length of the curve's end tangents (connector defaults: 0.6 and 80).
// Shorter tangents give a straighter middle.
// A backward link leaves its source to the left and enters its target from the right.
function getConnector(backward: boolean): connectors.ConnectorJSON {
    const curvature = Number(curvatureInput.value);
    return {
        name: 'curve',
        args: {
            sourceDirection: backward ? 'left' : 'right',
            targetDirection: backward ? 'right' : 'left',
            distanceCoefficient: curvature,
            angleTangentCoefficient: 40 * curvature
        }
    };
}

function createElement({ id, rank }: ElementData): dia.Element {
    const colorIndex = rank % rankColors.length;
    return new shapes.standard.Rectangle({
        id,
        rank,
        size: { width: ELEMENT_WIDTH, height: ELEMENT_HEIGHT },
        z: 2,
        attrs: {
            body: {
                fill: rankColors[colorIndex],
                stroke: 'rgba(0, 0, 0, 0.18)',
                rx: 4,
                ry: 4
            },
            label: {
                text: id,
                fill: rankLabelColors[colorIndex],
                fontSize: 13,
                fontWeight: 600,
                fontFamily: 'sans-serif'
            }
        }
    });
}

function createLink({ source, target }: LinkData): dia.Link {
    return new shapes.standard.Link({
        source: { id: source },
        target: {
            id: target,
            anchor: { name: 'midSide', args: { mode: 'horizontal', padding: MARKER_SIZE }}
        },
        z: 1,
        attrs: {
            line: {
                stroke: '#8a90a6',
                strokeWidth: 1.5,
                targetMarker: {
                    d: `M 0 -4 ${-MARKER_SIZE} 0 0 4 z`,
                    // Follows the stroke of the line, also when the highlight changes it.
                    fill: 'context-stroke'
                }
            }
        }
    });
}

// A link to an earlier rank.
function isBackward(link: dia.Link): boolean {
    return getRankSpan(link) < 0;
}

// The backward links are dashed and drawn below the other links.
function styleLinks() {
    graph.getLinks().forEach((link) => {
        const backward = isBackward(link);
        link.connector(getConnector(backward));
        if (backward) {
            link.set('z', 0);
            link.attr('line/strokeDasharray', '6 4');
        }
    });
}

// The swimlanes and the headers of the ranks are plain SVG,
// drawn behind the cells in the back layer of the paper.
const vRanks = V('g', { class: 'ranked-ranks' });
vRanks.appendTo(paper.getLayerView(dia.Paper.Layers.BACK).el);

// The ranks returned by the layout, the empty ones included.
let ranks: DirectedGraph.Rank[] = [];

// Draws a lane for every rank over the whole height of the paper and a header at its top.
function drawRanks() {
    const area = paper.getArea();
    // The headers keep their size and their distance from the top of the paper at any scale,
    // unless the narrowest lane is too small for them.
    const { sy: scale } = paper.scale();
    // The first and the last lane are extended to the border of the paper.
    const lanes = ranks.map(({ start, end }, index) => ({
        start: (index === 0) ? Math.min(area.x, start) : start,
        end: (index === ranks.length - 1) ? Math.max(area.x + area.width, end) : end
    }));
    const minLaneSize = Math.min(...lanes.map(({ start, end }) => end - start));
    const fontSize = Math.min(HEADER_FONT_SIZE, minLaneSize * scale / HEADER_EM_WIDTH);
    // The headers are centered above the elements of the rank.
    const columns = new Map<number, number>();
    graph.getElements().forEach((element) => {
        columns.set(getRank(element), element.getBBox().center().x);
    });
    const vLanes: V[] = [];
    const vHeaders: V[] = [];
    ranks.forEach(({ rank, start, end, empty }, index) => {
        const lane = lanes[index];
        const vLane = V('rect', {
            x: lane.start,
            y: area.y,
            width: lane.end - lane.start,
            height: area.height
        });
        vLane.addClass('ranked-lane');
        vLane.toggleClass('ranked-lane-odd', index % 2 === 1);
        vLane.toggleClass('ranked-lane-empty', empty);
        vLanes.push(vLane);

        const vHeader = V('text', {
            x: columns.get(rank) ?? (start + end) / 2,
            y: area.y + (HEADER_HEIGHT / 2) / scale,
            'font-size': fontSize / scale
        });
        vHeader.addClass('ranked-header');
        vHeader.toggleClass('ranked-header-empty', empty);
        vHeader.text(`Rank ${rank + 1}`);
        vHeaders.push(vHeader);
    });
    // The headers are drawn over all the lanes.
    vRanks.empty().append([...vLanes, ...vHeaders]);
}

function updateOutputs() {
    [...rangeInputs, curvatureInput].forEach((input) => {
        const output = document.querySelector(`output[for="${input.id}"]`) as HTMLOutputElement;
        output.textContent = input.value;
    });
}

function build() {
    updateOutputs();
    const { elements, links } = generate({
        seed: Number(seedInput.value),
        rankCount: Number(ranksInput.value),
        emptyRankCount: Number(emptyRanksInput.value),
        elementCount: Number(elementsInput.value),
        linkCount: Number(linksInput.value),
        backwardLinkCount: Number(backwardLinksInput.value)
    });
    graph.resetCells([
        ...elements.map(createElement),
        ...links.map(createLink)
    ]);
    styleLinks();
    ranks = layoutRanked(graph, {
        emptyRankSize: Number(emptyRankSizeInput.value),
        jumpLinkRoom: jumpLinkRoomInput.checked
    });
    if (centerRanksInput.checked) {
        centerRanks(graph);
    }
    fit();
}

// Fits the diagram into the paper below the rank headers and draws the ranks over the visible area.
function fit() {
    paper.transformToFitContent({
        padding: { top: PADDING + HEADER_HEIGHT, right: PADDING, bottom: PADDING, left: PADDING },
        maxScale: 1,
        useModelGeometry: true,
        horizontalAlign: 'middle',
        verticalAlign: 'middle'
    });
    drawRanks();
}

const SELECTED_HIGHLIGHT = 'ranked-selected';
const NEIGHBOR_HIGHLIGHT = 'ranked-neighbor';
const LINK_HIGHLIGHT = 'ranked-link';
const DIMMED_HIGHLIGHT = 'ranked-dimmed';

function clearHighlight() {
    [SELECTED_HIGHLIGHT, NEIGHBOR_HIGHLIGHT, LINK_HIGHLIGHT, DIMMED_HIGHLIGHT].forEach((id) => {
        dia.HighlighterView.removeAll(paper, id);
    });
}

// Highlights the element, its links and its neighbors, and dims the rest.
function highlight(element: dia.Element) {
    clearHighlight();
    const links = graph.getConnectedLinks(element);
    const neighbors = graph.getNeighbors(element);
    const related = new Set<dia.Cell>([element, ...links, ...neighbors]);
    highlighters.mask.add(element.findView(paper), 'body', SELECTED_HIGHLIGHT, {
        padding: 4,
        attrs: { stroke: '#0f172a', strokeWidth: 3 }
    });
    neighbors.forEach((neighbor) => {
        highlighters.mask.add(neighbor.findView(paper), 'body', NEIGHBOR_HIGHLIGHT, {
            padding: 3,
            attrs: { stroke: '#0f172a', strokeWidth: 1.5 }
        });
    });
    links.forEach((link) => {
        highlighters.addClass.add(link.findView(paper), 'line', LINK_HIGHLIGHT, {
            className: 'ranked-link-highlighted'
        });
    });
    graph.getCells().forEach((cell) => {
        if (related.has(cell)) {
            return;
        }
        highlighters.addClass.add(cell.findView(paper), 'root', DIMMED_HIGHLIGHT, {
            className: 'ranked-dimmed'
        });
    });
}

paper.on('element:pointerclick', (elementView: dia.ElementView) => highlight(elementView.model));
paper.on('blank:pointerclick', () => clearHighlight());

window.addEventListener('resize', () => fit());

seedInput.addEventListener('input', () => build());
rangeInputs.forEach((input) => input.addEventListener('input', () => build()));
jumpLinkRoomInput.addEventListener('change', () => build());
centerRanksInput.addEventListener('change', () => build());
curvatureInput.addEventListener('input', () => {
    updateOutputs();
    graph.getLinks().forEach((link) => link.connector(getConnector(isBackward(link))));
});
randomizeButton.addEventListener('click', () => {
    seedInput.value = String(1 + Math.floor(Math.random() * 99999));
    build();
});

build();
paper.unfreeze();
