import { ui } from '@joint/plus';
import { cellNamespace, applicationModelNamespace } from '../diagram/namespaces';
import { Attribute } from '../diagram/const';
import { Input, Output, Constant } from '../diagram/models';
import { cellGroups, cellRegistry, getDefaultParameters } from '../registry';

import type { dia } from '@joint/plus';
import type { NodeTypes } from '../diagram/const';

/**
 * The group of the module ports and constants.
 */
const PORTS_GROUP = 'ports';

/**
 * Create a stencil with the module ports, the constant and all the cells of the registry.
 * The shapes are dragged and dropped onto the paper. A picker (`picker: true`) shows the cells
 * only: they're picked by a click (see `pickCell()`).
 */
export function createStencil(paperScroller: ui.PaperScroller, containerEl: HTMLElement, { picker = false } = {}): ui.Stencil {
    const shapes: { [groupName: string]: dia.Element[] } = {};
    const groups: { [groupName: string]: ui.Stencil.Group } = {};
    if (!picker) {
        groups[PORTS_GROUP] = { label: 'Ports', index: 0 };
        shapes[PORTS_GROUP] = [
            new Input({ [Attribute.Name]: 'in' }),
            new Output({ [Attribute.Name]: 'out' }),
            new Constant({ [Attribute.Value]: '0' }),
        ];
    }
    Object.entries(cellGroups).forEach(([groupId, { label }], index) => {
        groups[groupId] = { label, index: index + 1 };
        shapes[groupId] = [];
    });
    Object.values(cellRegistry).forEach((definition) => {
        const ShapeClass = applicationModelNamespace[definition.shape as typeof NodeTypes[keyof typeof NodeTypes]];
        shapes[definition.group].push(new ShapeClass({
            [Attribute.CellType]: definition.type,
            [Attribute.Parameters]: getDefaultParameters(definition),
            // The name is displayed below the shape (e.g. `ADD` for `$add`, `NAND` for `$_NAND_`)
            [Attribute.Name]: definition.type.replace(/^\$_?|_$/g, '').toUpperCase(),
        }));
    });

    const stencil = new ui.Stencil({
        paper: paperScroller,
        width: '100%',
        groups,
        canDrag: () => !picker,
        // Snap the dropped shapes to the paper grid
        usePaperGrid: true,
        dropAnimation: false,
        search: {
            '*': [Attribute.Name, Attribute.CellType, 'type'],
        },
        paperOptions: {
            cellViewNamespace: cellNamespace,
            // The shapes in the stencil are not interactive (e.g. no wire dragging from the ports)
            interactive: false,
            background: { color: 'transparent' },
        },
        layout: {
            columns: picker ? 6 : 3,
            columnWidth: 'compact',
            rowHeight: 'compact',
            horizontalAlign: 'middle',
            verticalAlign: 'middle',
            marginX: 16,
            marginY: 24,
            columnGap: 20,
            rowGap: 30,
            resizeToFit: false,
        }
    });
    stencil.render();
    // The shapes are measured when loaded: the stencil is in the document
    containerEl.appendChild(stencil.el);
    // TS can't select the overload of the groups
    stencil.load(shapes as unknown as dia.Cell[]);
    return stencil;
}
