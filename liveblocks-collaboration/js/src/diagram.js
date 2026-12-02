import { anchors, dia, elementTools, linkTools, shapes, util } from '@joint/core';

export const COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#f43f5e'];

// Lucide icons (lucide.dev, ISC license), each one path in a 24 x 24 box.
const ICONS = {
    inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
    cpu: 'M12 20v2M12 2v2M17 20v2M17 2v2M2 12h2M2 17h2M2 7h2M20 12h2M20 17h2M20 7h2M7 20v2M7 2v2M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 8h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z',
    database: 'M3 5a9 3 0 1 0 18 0a9 3 0 1 0-18 0M3 5V19A9 3 0 0 0 21 19V5M3 12A9 3 0 0 0 21 12',
    bell: 'M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
    file: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7ZM14 2v4a2 2 0 0 0 2 2h4'
};

// The diagram a new room starts with.
export const INITIAL_TILES = {
    ingest: { x: 20, y: 50, name: 'Ingest', role: 'Source', icon: 'inbox', color: COLORS[0] },
    transform: { x: 20, y: 220, name: 'Transform', role: 'Worker', icon: 'cpu', color: COLORS[1] },
    store: { x: 196, y: 135, name: 'Store', role: 'Sink', icon: 'database', color: COLORS[2] }
};

export const INITIAL_FLOWS = {
    f1: { source: { id: 'ingest', port: 'bottom' }, target: { id: 'transform', port: 'top' } },
    f2: { source: { id: 'transform', port: 'right' }, target: { id: 'store', port: 'left' } }
};

const TILE_SIZE = { width: 176, height: 64 };

// A port on every side. Its circle is a magnet: a link is dragged out of it.
const PORT = {
    attrs: { circle: { r: 6, magnet: true, class: 'port' } },
    label: { markup: [] }
};

export class Tile extends dia.Element {
    preinitialize() {
        this.markup = util.svg`
            <rect @selector="body" class="tile" />
            <rect @selector="iconBackground" class="tile-icon-bg" />
            <path @selector="icon" class="tile-icon" />
            <text @selector="label" class="tile-label" />
            <text @selector="role" class="tile-role" />
        `;
    }

    defaults() {
        return util.defaultsDeep({
            type: 'example.Tile',
            size: TILE_SIZE,
            attrs: {
                body: { width: 'calc(w)', height: 'calc(h)' },
                iconBackground: { x: 14, y: 16, width: 32, height: 32 },
                icon: { transform: 'translate(20 22) scale(0.8333)' },
                label: { x: 58, y: 25, textVerticalAnchor: 'middle' },
                role: { x: 58, y: 41, textVerticalAnchor: 'middle' }
            },
            ports: {
                groups: {
                    top: { ...PORT, position: 'top' },
                    right: { ...PORT, position: 'right' },
                    bottom: { ...PORT, position: 'bottom' },
                    left: { ...PORT, position: 'left' }
                },
                items: [
                    { id: 'top', group: 'top' },
                    { id: 'right', group: 'right' },
                    { id: 'bottom', group: 'bottom' },
                    { id: 'left', group: 'left' }
                ]
            }
        }, super.defaults);
    }

    // Applies the color: the icon background and the ports.
    setColor(color, opt) {
        this.set('color', color, opt);
        this.attr('iconBackground/fill', color, opt);
        this.getPorts().forEach((port) => {
            this.portProp(port.id, 'attrs/circle/stroke', color, opt);
        });
    }
}

export class Flow extends shapes.standard.Link {
    defaults() {
        return util.defaultsDeep({
            type: 'example.Flow',
            attrs: {
                line: {
                    stroke: '#94a3b8',
                    strokeWidth: 2,
                    targetMarker: { d: 'M 9 -4.5 0 0 9 4.5 z' }
                }
            }
        }, super.defaults);
    }
}

export const cellNamespace = { ...shapes, example: { Tile, Flow } };

export function createTile(id, { x, y, name, role, icon, color }) {
    const tile = new Tile({
        id,
        position: { x, y },
        attrs: {
            icon: { d: ICONS[icon] },
            label: { text: name },
            role: { text: role }
        }
    });
    tile.setColor(color);
    return tile;
}

export function createFlow(id, { source, target }) {
    return new Flow({ id, source, target });
}

// The buttons shown on hover: a white circle with an icon.
function button(name, icon) {
    return [{
        tagName: 'circle',
        selector: 'button',
        className: `tool-button tool-button-${name}`,
        attributes: { r: 9 }
    }, {
        tagName: 'path',
        selector: 'icon',
        className: 'tool-icon',
        attributes: { d: icon }
    }];
}

const COLOR_BUTTON = button('color', 'M -3 0 a 3 3 0 1 0 6 0 a 3 3 0 1 0 -6 0');
const REMOVE_BUTTON = button('remove', 'M -3.5 -3.5 L 3.5 3.5 M 3.5 -3.5 L -3.5 3.5');

// Creates the paper and its graph. The diagram knows nothing about Liveblocks:
// adding, recoloring and removing a tile only trigger the `tile:add`,
// `tile:color` and `tile:remove` paper events.
export function createDiagram(el) {
    const graph = new dia.Graph({}, { cellNamespace });
    const paper = new dia.Paper({
        el,
        model: graph,
        cellViewNamespace: cellNamespace,
        width: '100%',
        height: '100%',
        gridSize: 10,
        background: { color: '#f8fafc' },
        // Drag a link out of a port and drop it on a port of another tile.
        defaultLink: () => new Flow(),
        // A flow leaves and enters a port on its outer side, away from the
        // tile, and curves out of it in that direction.
        defaultAnchor: (endView, endMagnet, ...args) => {
            const port = endView.findAttribute('port', endMagnet);
            const anchor = port ? anchors[endView.model.getPort(port).group] : anchors.center;
            return anchor(endView, endMagnet, ...args);
        },
        defaultConnectionPoint: { name: 'anchor' },
        defaultConnector: { name: 'curve' },
        magnetThreshold: 'onleave',
        linkPinning: false,
        snapLinks: { radius: 24 },
        validateConnection: (sourceView, sourceMagnet, targetView, targetMagnet) => {
            return Boolean(targetMagnet) && sourceView !== targetView;
        },
        highlighting: {
            connecting: { name: 'addClass', options: { className: 'connecting' } }
        },
        // A flow is added or removed, never changed: no vertices, and its ends stay put.
        interactive: {
            linkMove: false,
            vertexAdd: false,
            vertexMove: false,
            vertexRemove: false,
            arrowheadMove: false
        }
    });

    // A flow takes the color of the tile it starts from.
    const colorFlow = (flow) => {
        const source = flow.getSourceElement();
        if (source) flow.attr('line/stroke', source.get('color'));
    };
    graph.on('add', (cell) => {
        if (cell.isLink()) colorFlow(cell);
    });
    graph.on('change:color', (tile) => {
        graph.getConnectedLinks(tile, { outbound: true }).forEach(colorFlow);
    });

    // Hover a tile to change its color or remove it, a flow to remove it.
    paper.on('element:mouseenter', (elementView) => {
        const tile = elementView.model;
        elementView.addTools(new dia.ToolsView({
            tools: [
                new elementTools.Button({
                    markup: COLOR_BUTTON,
                    // Measure from the tile itself, not from the tile with its ports.
                    useModelGeometry: true,
                    x: 'calc(w - 38)',
                    y: 16,
                    action: () => {
                        const index = COLORS.indexOf(tile.get('color'));
                        paper.trigger('tile:color', tile, COLORS[(index + 1) % COLORS.length]);
                    }
                }),
                new elementTools.Button({
                    markup: REMOVE_BUTTON,
                    useModelGeometry: true,
                    x: 'calc(w - 16)',
                    y: 16,
                    action: () => paper.trigger('tile:remove', tile)
                })
            ]
        }));
    });
    // Double-click the blank area to add a tile there.
    paper.on('blank:pointerdblclick', (evt, x, y) => {
        const { width, height } = TILE_SIZE;
        paper.trigger('tile:add', {
            x: x - width / 2,
            y: y - height / 2,
            role: 'Step',
            icon: 'file',
            color: COLORS[0]
        });
    });
    paper.on('element:mouseleave', (elementView) => elementView.removeTools());
    paper.on('link:mouseenter', (linkView) => {
        linkView.addTools(new dia.ToolsView({
            tools: [new linkTools.Remove({ markup: REMOVE_BUTTON, distance: '50%' })]
        }));
    });
    paper.on('link:mouseleave', (linkView) => linkView.removeTools());

    return paper;
}

// Draws the cursors of the others: a list of `{ name, color, x, y }`, each
// position in graph coordinates.
export function drawCursors(paper, cursors) {
    paper.el.querySelectorAll('.cursor').forEach((cursorEl) => cursorEl.remove());
    cursors.forEach(({ name, color, x, y }) => {
        const point = paper.localToPaperPoint(x, y);
        const cursorEl = document.createElement('div');
        cursorEl.className = 'cursor';
        cursorEl.textContent = name;
        cursorEl.style.background = color;
        cursorEl.style.transform = `translate(${point.x}px, ${point.y}px)`;
        paper.el.appendChild(cursorEl);
    });
}
