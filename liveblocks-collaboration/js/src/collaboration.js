import { createClient, LiveMap, LiveObject } from '@liveblocks/client';
import { INITIAL_TILES, INITIAL_FLOWS, createTile, createFlow, drawCursors } from './diagram.js';

// The storage of a new room: the shared document the diagram is drawn from.
// Every tile and every flow is a `LiveObject` in a `LiveMap`, keyed by its id.
function initialStorage() {
    const toLiveMap = (data) => new LiveMap(
        Object.entries(data).map(([id, value]) => [id, new LiveObject(value)])
    );
    return { tiles: toLiveMap(INITIAL_TILES), flows: toLiveMap(INITIAL_FLOWS) };
}

// Connects the diagram to a Liveblocks room. Returns once the storage of the
// room is loaded and drawn.
export async function collaborate(paper, { publicApiKey, roomId, name, color }) {
    const graph = paper.model;
    const client = createClient({ publicApiKey, throttle: 16 });
    const { room } = client.enterRoom(roomId, {
        initialPresence: { name, color, cursor: null },
        initialStorage
    });

    // Presence: live, per-person state that is not stored, e.g. the cursor.
    // It is sent in graph coordinates, so it lands right at any zoom and scroll.
    paper.el.addEventListener('pointermove', (evt) => {
        room.updatePresence({
            cursor: paper.clientToLocalPoint(evt.clientX, evt.clientY).toJSON()
        });
    });
    paper.el.addEventListener('pointerleave', () => {
        room.updatePresence({ cursor: null });
    });

    // Draw the cursors of the others.
    room.subscribe('others', (others) => {
        drawCursors(paper, others
            .filter(({ presence }) => presence.cursor)
            .map(({ presence }) => ({ name: presence.name, color: presence.color, ...presence.cursor })));
    });

    const { root } = await room.getStorage();
    const tiles = root.get('tiles');
    const flows = root.get('flows');
    // The ids of the flows seen in the storage. A flow being dragged out of
    // a port is in the graph, but not in the storage yet.
    const storedFlows = new Set();

    // Storage -> graph: draw the stored tiles and flows. The `remote` flag
    // marks the changes that come from the storage, so they are not sent back.
    const sync = () => {
        const tileData = tiles.toJSON();
        const flowData = flows.toJSON();
        Object.entries(tileData).forEach(([id, data]) => {
            const tile = graph.getCell(id);
            if (tile) {
                tile.position(data.x, data.y, { remote: true });
                tile.setColor(data.color, { remote: true });
            } else {
                graph.addCell(createTile(id, data), { remote: true });
            }
        });
        graph.getElements().forEach((tile) => {
            if (!(tile.id in tileData)) tile.remove({ remote: true });
        });
        Object.entries(flowData).forEach(([id, data]) => {
            storedFlows.add(id);
            if (graph.getCell(id)) return;
            if (!(data.source.id in tileData) || !(data.target.id in tileData)) {
                // Its tile was removed while the flow was being connected.
                flows.delete(id);
                return;
            }
            graph.addCell(createFlow(id, data), { remote: true });
        });
        graph.getLinks().forEach((flow) => {
            if (storedFlows.has(flow.id) && !(flow.id in flowData)) {
                flow.remove({ remote: true });
            }
        });
    };
    sync();
    room.subscribe(tiles, sync, { isDeep: true });
    room.subscribe(flows, sync, { isDeep: true });

    // Graph -> storage: write what the user changed.
    graph.on('change:position', (tile, position, opt) => {
        if (opt.remote) return;
        // The tile may have been removed by someone else in the meantime.
        const item = tiles.get(tile.id);
        if (item) item.update(position);
    });
    // A link dragged out of a port was dropped on another port.
    paper.on('link:connect', (linkView) => {
        const flow = linkView.model;
        flows.set(flow.id, new LiveObject({ source: flow.source(), target: flow.target() }));
    });
    graph.on('remove', (cell, collection, opt) => {
        if (opt.remote || !cell.isLink()) return;
        flows.delete(cell.id);
    });

    // To add, remove or recolor a tile, change the storage, not the graph.
    // `sync()` then updates every graph, yours included.
    // A new tile is named after the person who added it.
    paper.on('tile:add', (data) => {
        const id = Math.random().toString(36).slice(2);
        tiles.set(id, new LiveObject({ ...data, name }));
    });
    paper.on('tile:color', (tile, color) => {
        // The tile may have been removed by someone else in the meantime.
        const item = tiles.get(tile.id);
        if (item) item.update({ color });
    });
    // Remove the tile and its flows in one go, so the others never see
    // a flow without its tile.
    paper.on('tile:remove', (tile) => {
        room.batch(() => {
            graph.getConnectedLinks(tile).forEach((flow) => flows.delete(flow.id));
            tiles.delete(tile.id);
        });
    });
}
