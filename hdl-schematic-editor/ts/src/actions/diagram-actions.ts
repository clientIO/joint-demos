import { util } from '@joint/plus';
// Diagram
import { Attribute, NodeTypes, LAYOUT_BATCH_NAME } from '../diagram/const';
import { layoutGraph } from '../system/diagram/builder';
import { extractNodesIds } from '../system/diagram/data/utils';
import {
    replaceNodeData,
    disconnectInputPort,
    snapToGrid
} from '../diagram/data/manipulation';
import {
    getDefaultCellData,
    getDefaultConstantData,
    getDefaultInputData,
    getDefaultOutputData,
} from '../diagram/data/defaults';
// Yosys
import { getTopModuleName, yosysToDiagram } from '../yosys/import';
import { getCellWidth, getDefaultParameters, resolveCellDefinition } from '../registry';
// Config
import { appConfig } from '../configs';
// Actions
import { openMessageDialog } from './dialog-actions';

import type { dia } from '@joint/plus';
import type { App } from '../app';
import type { Edge, HdlCell, Node } from '../diagram/models';
import type { Model, NodeData } from '../diagram/types';
import type { YosysJSON } from '../yosys/types';
import type { CellDefinition } from '../registry';

/**
 * Loads the top module of the given Yosys JSON into the app.
 * Yosys JSON does not store the positions, so the loaded diagram is laid out with ELK.
 */
export async function loadYosysJSON(app: App, document: YosysJSON) {
    const { diagramData, graph, history, scroller, paperContainerEl } = app;

    let moduleName: string;
    let diagram;
    try {
        moduleName = getTopModuleName(document);
        diagram = yosysToDiagram(document, moduleName);
    } catch (error) {
        openMessageDialog(app, 'Invalid Yosys JSON', `${(error as Error).message || error}`);
        return;
    }

    // Hide the diagram until it's laid out
    paperContainerEl.classList.add('loading');

    app.setYosysDocument(document, moduleName);
    // The new nodes have no position until they are laid out. The loading is a layout
    // batch, so the listeners can wait for the positions (e.g. the router, see `avoid-router.ts`).
    graph.startBatch(LAYOUT_BATCH_NAME);
    try {
        // Reset the diagram data
        diagramData.fromJSON(diagram);
        // Compute the initial positions
        await layoutDiagram(app);
    } finally {
        graph.stopBatch(LAYOUT_BATCH_NAME);
    }
    // Reset the history after loading a new diagram (the layout is not undoable)
    history.reset();

    // Zoom to fit the loaded diagram.
    scroller.zoomToFit({
        useModelGeometry: true,
        padding: 50,
        maxScale: 1.5,
    });

    paperContainerEl.classList.remove('loading');
}

/**
 * Loads the given example netlist (see `appConfig.examples`).
 */
export async function loadExample(app: App, file: string) {
    const response = await fetch(`assets/examples/${file}`);
    await loadYosysJSON(app, await response.json());
}

/**
 * Lays out the diagram with ELK and stores the new positions in the data (it can be undone).
 * The links are then routed by the avoid router.
 */
export async function layoutDiagram(app: App) {
    const { graph, diagramData } = app;

    // The layout input is ordered by the diagram data (the same order the graph is built in),
    // so the same diagram is always laid out the same way (e.g. after loading or with the
    // "Auto layout" button), whatever the order of the cells in the graph is after the edits.
    await layoutGraph(graph, false, extractNodesIds(diagramData.toJSON()));
    // Align the nodes (and so the pins and the wires) to the grid, with their obstacles
    graph.getElements().forEach((element) => {
        if (element.isEmbedded()) return;
        const { x, y } = snapToGrid(element.position());
        element.position(x, y, { deep: true });
    });
    storeNodePositions(app);
}

/**
 * Stores the current positions of the nodes (e.g. after they are moved) in the diagram data.
 * Only the positions which differ from the data are stored.
 */
export function storeNodePositions(app: App) {
    const { graph, diagramData } = app;

    const ids: dia.Cell.ID[] = [];
    const changes: { [id: string]: Partial<NodeData> } = {};
    graph.getElements().forEach((element) => {
        const data = diagramData.get(element.id as string) as NodeData | undefined;
        if (!data) return;
        const { x, y } = element.position();
        const position = data.position as dia.Point | undefined;
        if (position && position.x === x && position.y === y) return;
        ids.push(element.id);
        changes[element.id] = { position: { x, y }};
    });
    if (ids.length === 0) return;
    // The graph is already up to date, no need to rebuild it
    diagramData.changeNodes(ids, changes, { build: false });
}

/**
 * Resets the diagram to a module with a single input and a single output.
 */
export function resetDiagram(app: App) {
    loadYosysJSON(app, {
        modules: {
            [appConfig.defaultModuleName]: {
                attributes: { top: 1 },
                ports: {
                    a: { direction: 'input', bits: [2] },
                    y: { direction: 'output', bits: [3] },
                },
                cells: {},
                netnames: {}
            }
        }
    });
}

/**
 * Removes the given model from the diagram.
 */
export function removeModel(app: App, model: Model) {
    const { diagramData } = app;

    if (model.isLink()) {
        removeEdge(app, model as Edge);
        return;
    }
    diagramData.removeNode(model.id);
}

/**
 * Removes the given edge from the diagram.
 */
export function removeEdge(app: App, edge: Edge) {
    const { diagramData } = app;
    const netSource = edge.getNetSource();

    diagramData.removeEdge({
        id: netSource.id!,
        portId: netSource.port as string | undefined
    }, {
        id: edge.target().id!,
        portId: edge.target().port as string | undefined
    });
}

// Adding nodes

/**
 * Creates a node from the given data at the given position.
 */
export function addNode(app: App, data: NodeData, position: dia.Point): Node {
    const { diagramData, graph } = app;
    const id = diagramData.createNode({ ...data, position: snapToGrid(position) });
    return graph.getCell(id) as Node;
}

/**
 * Creates the data of a node dropped from the stencil. The dropped element (already
 * added to the graph by the stencil) becomes the node: it keeps its id.
 */
export function addDroppedNode(app: App, element: dia.Element): Node {
    const { diagramData, graph } = app;
    const json = diagramData.toJSON();
    let data: NodeData;
    switch (element.get('type')) {
        case NodeTypes.Input:
            data = getDefaultInputData(json);
            break;
        case NodeTypes.Output:
            data = getDefaultOutputData(json);
            break;
        case NodeTypes.Constant:
            data = getDefaultConstantData();
            break;
        default: {
            const definition = resolveCellDefinition(element.get(Attribute.CellType));
            if (!definition) {
                element.remove();
                throw new Error(`Unknown cell type: ${element.get(Attribute.CellType)}`);
            }
            data = getDefaultCellData(definition, json);
        }
    }
    const position = snapToGrid(element.position());
    diagramData.createNode({ ...data, position }, element.id);
    return graph.getCell(element.id) as Node;
}

/**
 * Disconnects the wire driving the given input port.
 */
export function disconnectPort(app: App, node: dia.Element, portId: string) {
    const { diagramData } = app;
    diagramData.runInBatch('disconnect-port', () => {
        disconnectInputPort(app, node.id, portId);
    });
}

/**
 * Changes the type of the given cell. The name and the width are kept,
 * the wires connected to the ports which do not exist anymore are removed.
 */
export function changeCellType(app: App, cell: HdlCell, definition: CellDefinition) {
    const current = cell.getDefinition();
    const parameters = getDefaultParameters(definition, current ? getCellWidth(current, cell.getParameters()) : undefined);
    replaceNodeData(app, cell.id, {
        type: definition.shape as NodeData['type'],
        [Attribute.CellType]: definition.type,
        [Attribute.Parameters]: parameters,
    });
}

// IO

/**
 * Downloads the current diagram as a Yosys JSON file.
 */
export function downloadYosysJSON(app: App, fileName = 'netlist.json') {
    const blob = new Blob([JSON.stringify(app.getYosysJSON(), null, 2)], { type: 'application/json' });
    util.downloadBlob(blob, fileName);
}

/**
 * Loads the given Yosys JSON file (opened or dropped by the user).
 */
export async function loadYosysFile(app: App, file: File) {
    let json: YosysJSON;
    try {
        json = JSON.parse(await file.text());
    } catch {
        openMessageDialog(app, 'Invalid file', 'The file is not a valid JSON.');
        return;
    }
    loadYosysJSON(app, json);
}

/**
 * Opens a file dialog to load a Yosys JSON file.
 */
export function openFileDialog(app: App) {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json';
    fileInput.onchange = () => {
        const file = fileInput.files?.[0];
        if (file) loadYosysFile(app, file);
    };
    fileInput.click();
}
