import { g } from '@joint/plus';
import type { dia } from '@joint/plus';
import type { ConnectionStrategy, PaperOptions } from '@joint/react-plus';
import { isConnectionData, type ConnectionKind } from '../connections/connections';
import { footprintOf, isTerminalPort, shapePortsOf, type Size } from '../shapes/geometry';
import { specOf } from '../shapes/registry';
import { isShapeData } from '../shapes/shape-data';
import type { ShapeData } from '../shapes/types';
import { isLocked } from './locks';

/*
 * Where a link end connects: to the center of a pipe stub or a terminal (a port), else to a side of the element
 * (in the steps of the grid, or the middle of the side), and an arrow or a conveyor where it is dropped.
 */

/** The grid the elements move on and the ends of the links snap to. */
export const GRID_SIZE = 10;

/** The data of a cell, if it is a shape's. */
function shapeDataOf(data: unknown): ShapeData | undefined {
    return isShapeData(data) ? data : undefined;
}

const percent = (value: number, length: number) => `${length > 0 ? Number(((value / length) * 100).toFixed(3)) : 0}%`;
const clamp = (value: number, max: number) => Math.max(0, Math.min(max, value));
const snap = (value: number) => Math.round(value / GRID_SIZE) * GRID_SIZE;

/**
 * Where the dropped end connects: a port as it is (its center); on an element without one, the side nearest to the
 * drop point (on the grid, or its middle); an arrow anywhere inside, a conveyor where dropped (a chute).
 */
export const connectionStrategy: ConnectionStrategy = ({ end, model, dropPoint, link }) => {
    if (!model.isElement()) {
        return end;
    }
    const element = model;
    const { width, height } = element.size();
    const local = element.getRelativePointFromAbsolute(dropPoint);
    const linkData: unknown = link.get('data');
    const kind = isConnectionData(linkData) ? linkData.kind : undefined;
    // WORKAROUND (@joint/react 4.3.4, https://github.com/clientIO/joint/issues/3531): the built-in `pin` measures the
    // rendered magnet and does not clamp. Temporary: use `connectionStrategy={{ pin, customize }}` once
    // `connectionStrategies.pin()` is released and the React option exposes `useModelGeometry` and `clamp`.
    if (kind === 'Arrow' || kind === 'Conveyor') {
        const x = kind === 'Arrow' ? clamp(local.x, width) : local.x;
        const y = kind === 'Arrow' ? clamp(local.y, height) : local.y;
        return { ...end, anchor: { name: 'topLeft', args: { dx: percent(x, width), dy: percent(y, height), rotate: true, useModelGeometry: true }}};
    }
    if (end.port !== undefined) {
        // The paper's default anchor: the center of the port.
        return { ...end, anchor: undefined };
    }
    const spec = specOf(shapeDataOf(element.get('data'))?.kind);
    const isMiddles = spec?.anchors === 'middles';
    // The point of the box nearest to the drop point: on a vertical side or a horizontal one.
    const distances = [local.x, width - local.x, local.y, height - local.y];
    const nearest = distances.indexOf(Math.min(...distances));
    const isVertical = nearest < 2;
    const x = isVertical ? (nearest === 0 ? 0 : width) : isMiddles ? width / 2 : clamp(snap(local.x), width);
    const y = isVertical ? (isMiddles ? height / 2 : clamp(snap(local.y), height)) : nearest === 2 ? 0 : height;
    // Relative to the size, kept on the grid when the element is resized (see `gridSide`).
    return { ...end, anchor: { name: 'gridSide', args: { dx: percent(x, width), dy: percent(y, height), rotate: true, useModelGeometry: true }}};
};

// The shapes nothing connects to: the background ones.
const UNCONNECTABLE = new Set(['Screen', 'Group', 'Rectangle', 'Ellipse']);

/**
 * Whether a connection of the kind may connect to the shape, at the port or at its body (no port): a pipe to a pipe
 * stub (to a side of a shape without any), a wire to an electrical terminal, a signal line, an arrow and a conveyor to
 * the body. No pipe nor conveyor to an electrical shape (terminals only), to a label an arrow only.
 */
export function acceptsConnection(kind: ConnectionKind, data: ShapeData, size: Size, port: string | undefined): boolean {
    const spec = specOf(data.kind);
    if (!spec || UNCONNECTABLE.has(spec.kind)) {
        return false;
    }
    if (spec.kind === 'Label') {
        return kind === 'Arrow';
    }
    const ports = shapePortsOf(spec, data, size);
    const hasStubs = (ports.stubs ?? []).length > 0;
    const isElectrical = !hasStubs && (ports.terminals ?? []).length > 0;
    switch (kind) {
        case 'Pipe':
            return hasStubs ? port !== undefined && !isTerminalPort(ports, port) : !isElectrical;
        case 'Wire':
            return isTerminalPort(ports, port);
        case 'SignalLine':
        case 'Arrow':
            return port === undefined;
        case 'Conveyor':
            return port === undefined && !isElectrical;
    }
}

/** Where a dragged end of a connection may connect (see `acceptsConnection()`): to an element that is not locked. */
const validateConnection: dia.Paper.Options['validateConnection'] = (sourceView, sourceMagnet, targetView, targetMagnet, end, linkView) => {
    const [view, magnet] = end === 'source' ? [sourceView, sourceMagnet] : [targetView, targetMagnet];
    const linkData: unknown = linkView.model.get('data');
    if (!view?.model.isElement() || isLocked(view.model) || !isConnectionData(linkData)) {
        return false;
    }
    const data = shapeDataOf(view.model.get('data'));
    const port = magnet ? view.findAttribute('port', magnet) ?? undefined : undefined;
    return data !== undefined && acceptsConnection(linkData.kind, data, view.model.size(), port);
};

/**
 * The box of a shape is its whole drawing: a dragged end is looked for around it, and the pipe stubs reach out of the
 * element's own box (what the paper measures by default). Anything else is measured as drawn.
 */
const measureNode: dia.Paper.Options['measureNode'] = (node, view) => {
    const { model } = view;
    const data = node === view.el && model.isElement() ? shapeDataOf(model.get('data')) : undefined;
    const spec = specOf(data?.kind);
    return model.isElement() && data && spec ? new g.Rect(footprintOf(spec, data, model.size())) : view.computeNodeBoundingRect(node);
};

/**
 * The rules for the canvas.
 * WORKAROUND (@joint/react 4.3.4, https://github.com/clientIO/joint/issues/3681): the `validateConnection` prop
 * of the paper is not given the link (the rules depend on its kind) and it throws while the other end of the
 * link is connected to nothing. Use the prop and remove this once fixed.
 * It replaces the built-in rules of the prop too, on purpose: an end connects to an element only (see
 * `validateConnection`), both ends on the same element and a second link between the same ends are allowed (as in
 * the TS version).
 */
export const CONNECTION_OPTIONS: PaperOptions = { validateConnection, measureNode };
