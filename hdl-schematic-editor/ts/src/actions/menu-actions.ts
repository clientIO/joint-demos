import { g, ui } from '@joint/plus';
import { Attribute } from '../diagram/const';
import { config } from '../system/configs/system';
import { HdlCell } from '../diagram/models';
import { getDefaultCellData, getDefaultConstantData, getDefaultInputData, getDefaultOutputData } from '../diagram/data/defaults';
import { addNodeToPort, insertNodeOnEdge } from '../diagram/data/manipulation';
import { createStencil } from '../features/Stencil';
import { resolveCellDefinition } from '../registry';
// Actions
import { addNode, removeModel, removeEdge, disconnectPort, changeCellType, loadExample } from './diagram-actions';
import { appConfig } from '../configs';
import { openDialog } from './dialog-actions';
import { selectModel } from './selection-actions';
import { startPortConnectionInteraction } from './connect-nodes';

import { State } from '../const';

import type { dia } from '@joint/plus';
import type { App } from '../app';
import type { Node, Edge, HdlNode } from '../diagram/models';
import type { CellDefinition } from '../registry';
import type { NodeData } from '../diagram/types';

/**
 * A menu item: the text and the action. The node the action returns (if any) is selected.
 */
type MenuItem = [content: string, action: (evt: dia.Event) => Node | void];

/**
 * Open a context menu with the given items.
 */
function openMenu(app: App, target: dia.Point, anchor: ui.ContextToolbar.Options['anchor'], items: MenuItem[]) {
    const menu = new ui.ContextToolbar({
        tools: items.map(([content], index) => ({ action: `${index}`, content })),
        vertical: true,
        anchor,
        target
    });
    items.forEach(([, action], index) => menu.on(`action:${index}`, (evt: dia.Event) => {
        menu.remove();
        selectNode(app, action(evt));
    }));
    menu.render();
}

function selectNode(app: App, node: Node | void) {
    if (node) selectModel(app, node, { scrollIntoView: true });
}

/**
 * Open a dialog with all the cells of the registry. The cell created from the picked definition is selected.
 */
function pickCell(app: App, title: string, create: (definition: CellDefinition) => Node | void) {
    const content = document.createElement('div');
    content.className = 'cell-picker';
    const dialog = new ui.Dialog({ width: 640, title, content, draggable: true });
    openDialog(app, dialog);
    const stencil = createStencil(app.scroller, content, { picker: true });
    stencil.on('element:pointerclick', (elementView: dia.ElementView) => {
        const definition = resolveCellDefinition(elementView.model.get(Attribute.CellType));
        dialog.close();
        if (definition) selectNode(app, create(definition));
    });
    dialog.on('close', () => stencil.remove());
    (stencil.el.querySelector('.search') as HTMLInputElement).focus();
}

/**
 * The menu of the examples (below the given toolbar button).
 */
export function openExampleMenu(app: App, buttonEl: HTMLElement) {
    const { left, bottom } = buttonEl.getBoundingClientRect();
    openMenu(app, { x: left, y: bottom + 4 }, 'top-left', appConfig.examples.map(({ name, file }) => [name, () => { loadExample(app, file); }]));
}

/**
 * The menu of the paper (a right-click on the blank area): the new nodes are placed at the pointer.
 */
export function openPaperMenu(app: App, evt: dia.Event) {
    const { paper, diagramData } = app;
    const position = paper.clientToLocalPoint(evt.clientX!, evt.clientY!);
    openMenu(app, { x: evt.clientX!, y: evt.clientY! }, 'top-left', [
        ['Add input port', () => addNode(app, getDefaultInputData(diagramData.toJSON()), position)],
        ['Add output port', () => addNode(app, getDefaultOutputData(diagramData.toJSON()), position)],
        ['Add cell…', () => pickCell(app, 'Add a cell', (definition) => addNode(app, getDefaultCellData(definition, diagramData.toJSON()), position))],
    ]);
}

/**
 * The menu of a node (its menu button).
 */
export function openNodeMenu(app: App, node: Node, position: dia.Point) {
    const items: MenuItem[] = [];
    if (node instanceof HdlCell) items.push(['Change cell…', () => openChangeCellPicker(app, node)]);
    if (node.get(Attribute.Removable)) items.push(['Delete', () => removeModel(app, node)]);
    openMenu(app, position, 'top-left', items);
}

export function openChangeCellPicker(app: App, cell: HdlCell) {
    pickCell(app, 'Change the cell', (definition) => changeCellType(app, cell, definition));
}

/**
 * The menu of a port: an output port drives new nodes, an input port is driven by a new node.
 * The new nodes are as wide as the port.
 */
export function openPortMenu(app: App, node: HdlNode, portId: string) {
    const { paper, graph, state, diagramData } = app;
    const width = node.getPortWidth(portId);
    const portBBox = node.getPortBBox(portId);
    const json = () => diagramData.toJSON();

    if (node.getPort(portId)?.group === config.outboundPortGroupName) {
        const append = (data: NodeData) => addNodeToPort(app, data, node, portId, 'out');
        openMenu(app, paper.localToClientPoint(portBBox.rightMiddle().translate(8, 0)), 'left', [
            ['Add cell…', () => pickCell(app, 'Add a cell driven by the port', (definition) => append(getDefaultCellData(definition, json(), width)))],
            ['Add output port', () => append(getDefaultOutputData(json(), width))],
            ['Connect to input', (evt) => {
                // Prevent the context menu if the user cancels the interaction with right-click
                state.set(State.PointerCaptured, true);
                startPortConnectionInteraction(app, paper.findViewByModel(node) as dia.ElementView, evt, {
                    onInteractionEnd: () => state.delete(State.PointerCaptured),
                    portId
                });
            }],
        ]);
        return;
    }

    const prepend = (data: NodeData) => addNodeToPort(app, data, node, portId, 'in');
    const items: MenuItem[] = [
        ['Drive by a cell…', () => pickCell(app, 'Add a cell driving the port', (definition) => prepend(getDefaultCellData(definition, json(), width)))],
        ['Drive by an input port', () => prepend(getDefaultInputData(json(), width))],
        ['Drive by a constant', () => prepend(getDefaultConstantData(width))],
    ];
    if (graph.getConnectedLinks(node, { inbound: true }).some(link => link.target().port === portId)) {
        items.push(['Disconnect', () => disconnectPort(app, node, portId)]);
    }
    openMenu(app, paper.localToClientPoint(portBBox.leftMiddle().translate(-8, 0)), 'right', items);
}

/**
 * The menu of a wire (its button).
 */
export function openEdgeMenu(app: App, edge: Edge, position: dia.Point) {
    openMenu(app, new g.Point(position).translate(15, 0), 'left', [
        ['Insert cell…', () => pickCell(app, 'Insert a cell', (definition) => {
            return insertNodeOnEdge(app, getDefaultCellData(definition, app.diagramData.toJSON(), edge.getBusWidth()), edge);
        })],
        ['Delete wire', () => removeEdge(app, edge)],
    ]);
}
