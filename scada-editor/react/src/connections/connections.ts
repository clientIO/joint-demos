import { linkMarkerArrow, linkMarkerArrowOpen, linkMarkerCircle, linkMarkerDiamond, linkStyle, linkStyleLine, linkStyleWrapper, type LinkMarker, type LinkRecord } from '@joint/react-plus';
import type { Layer } from '../plant/layers';
import { isLineWidth, outlineWidthPx, type CellStyle, type LineWidth } from '../shapes/style';
import type { ColorField, PaletteGroup, ShapeData } from '../shapes/types';

/*
 * The connections of the diagram: pipes, wires, signal lines, arrows and conveyors. They are native links: their
 * look (the `style` of @joint/react or markup and attributes, router and connector) is computed from their data
 * (kind, style, routing, arrowheads, what the plant shows) whenever the data is written - see `withConnectionLook()`.
 */

/** How a link goes through its vertices. */
export type Routing = 'straight' | 'orthogonal' | 'smooth';

/** An arrowhead of an arrow. */
export type Arrowhead = 'none' | 'arrow' | 'open' | 'circle' | 'diamond';

/** The width of a link as the user sets it (a pipe and an arrow call it their size). */
export type { LineWidth };

const ROUTINGS: readonly Routing[] = ['straight', 'orthogonal', 'smooth'];
const ARROWHEAD_NAMES: readonly Arrowhead[] = ['none', 'arrow', 'open', 'circle', 'diamond'];

/** Whether a value is a routing. */
export const isRouting = (value: unknown): value is Routing => ROUTINGS.some((routing) => routing === value);
/** Whether a value is an arrowhead. */
export const isArrowhead = (value: unknown): value is Arrowhead => ARROWHEAD_NAMES.some((arrowhead) => arrowhead === value);

/** How much each line width scales the strokes. */
export const LINE_WIDTH_SCALES: Record<LineWidth, number> = { thin: 0.6, normal: 1, thick: 1.5 };

/** The kinds of connections. */
export type ConnectionKind = 'Pipe' | 'Wire' | 'SignalLine' | 'Arrow' | 'Conveyor';

/** The data of a connection: its kind, its style, how it goes, its arrowheads, what the plant shows on it. */
export interface ConnectionData extends ShapeData {
    readonly kind: ConnectionKind;
    readonly routing?: Routing;
    readonly sourceArrowhead?: Arrowhead;
    readonly targetArrowhead?: Arrowhead;
    /** The medium flows through it (a pipe) or it is live (a wire): set by the plant during a run. */
    readonly flowing?: boolean;
}

/** A kind of connection: its name, place in the palette, layer, ID series and the colors the user sets. */
export interface ConnectionSpec {
    readonly kind: ConnectionKind;
    readonly title: string;
    readonly description: string;
    readonly group: PaletteGroup;
    readonly layer: Layer;
    readonly routing: Routing;
    /** The start of its IDs; `null` - none (only a conveyor is a part of the plant). */
    readonly tagPrefix: string | null;
    readonly colorField: ColorField | null;
    readonly outlineField: ColorField | null;
    readonly accentField: ColorField | null;
    /** The name of its width in the inspector: a size (small to large), a thickness, or none to set. */
    readonly lineWidth: 'size' | 'thickness' | null;
    /** Its plant values when it is created. */
    readonly defaults?: Partial<ConnectionData>;
}

const PIPE_COLOR = 'var(--shape-pipe)';
const PIPE_OUTLINE = 'var(--shape-pipe-outline)';
const LABEL_COLOR = 'var(--shape-label)';
const LINE_COLOR: ColorField = { key: 'color', isPart: true };

/** The connections, as the palette lists them (in their groups). */
export const CONNECTIONS: Record<ConnectionKind, ConnectionSpec> = {
    Pipe: {
        kind: 'Pipe',
        title: 'Pipe',
        description: 'Carries the liquid or the gas between the equipment. Connect its ends to the pipe stubs of the equipment (or to the sides of the elements without stubs).',
        group: 'Piping',
        layer: 'pipes',
        routing: 'orthogonal',
        tagPrefix: null,
        colorField: { key: 'color', isPart: true, defaultValue: PIPE_COLOR },
        outlineField: { key: 'outline', isPart: true, defaultValue: PIPE_OUTLINE },
        accentField: null,
        lineWidth: 'size',
    },
    Wire: {
        kind: 'Wire',
        title: 'Wire',
        description: 'Connects the terminals of the electrical shapes. Live (in color) while the circuit is energized.',
        group: 'Electrical',
        layer: 'pipes',
        routing: 'orthogonal',
        tagPrefix: null,
        colorField: { ...LINE_COLOR, defaultValue: 'var(--shape-wire)' },
        outlineField: null,
        accentField: null,
        lineWidth: 'thickness',
    },
    SignalLine: {
        kind: 'SignalLine',
        title: 'Signal Line',
        description: 'Connects an instrument (a transmitter) to what it measures or controls.',
        group: 'Instruments',
        layer: 'instruments',
        routing: 'straight',
        tagPrefix: null,
        colorField: { ...LINE_COLOR, defaultValue: 'var(--shape-signal-line)' },
        outlineField: null,
        accentField: null,
        lineWidth: null,
    },
    Arrow: {
        kind: 'Arrow',
        title: 'Arrow',
        description: 'Points at a part of the plant (from a note, ...): an arrowhead at either end and its color set in the inspector.',
        group: 'Instruments',
        layer: 'instruments',
        routing: 'straight',
        tagPrefix: null,
        colorField: { ...LINE_COLOR, defaultValue: LABEL_COLOR },
        outlineField: null,
        accentField: null,
        lineWidth: 'size',
        defaults: { sourceArrowhead: 'none', targetArrowhead: 'arrow' },
    },
    Conveyor: {
        kind: 'Conveyor',
        title: 'Conveyor',
        description: 'A belt carrying bulk material between the equipment: straight, inclined or turning. Its cleats move while it runs (Power in the inspector).',
        group: 'Bulk Handling',
        layer: 'pipes',
        routing: 'straight',
        tagPrefix: 'CNV',
        colorField: { key: 'color', isPart: true, defaultValue: 'var(--shape-belt)' },
        outlineField: { key: 'outline', isPart: true, defaultValue: 'var(--shape-belt-outline)' },
        accentField: { key: 'accent', isPart: true, defaultValue: 'var(--shape-belt-cleat)' },
        lineWidth: null,
        defaults: { plant: { power: 1 }},
    },
};

/** Whether the kind is a connection's. */
export function isConnectionKind(kind: unknown): kind is ConnectionKind {
    return typeof kind === 'string' && Object.hasOwn(CONNECTIONS, kind);
}

/** Whether the data is a connection's. */
export function isConnectionData(data: unknown): data is ConnectionData {
    return typeof data === 'object' && data !== null && 'kind' in data && isConnectionKind(data.kind);
}

/** The pattern of the cleats across a conveyor's belt: their length along it and the gap after each. */
export const CLEAT_PATTERN = [3, 13] as const;
/** The widths of the strokes at the normal size. */
const PIPE_LINE = 10;
const PIPE_FLOW = 3;
const WIRE_LINE = 3;
const SIGNAL_LINE = 1.5;
const ARROW_LINE = 2;
const BELT_WIDTH = 14;
const BELT_OUTLINE_WIDTH = 20;
// The invisible wide strokes that make a link easy to grab: a thin one, a pipe or a belt.
const WRAPPER_WIDTH = 20;
const WIDE_WRAPPER_WIDTH = 40;

/**
 * The built-in markers of the arrowheads at the size of the arrow, as long as the TS ones: the built-in arrow and
 * chevron are 6 long (the TS ones 12), the circle 4 in radius (as the TS one), the diamond 8 long (the TS one 14,
 * which is narrower: 10 wide).
 */
const MARKERS: Record<Exclude<Arrowhead, 'none'>, (scale: number) => LinkMarker> = {
    arrow: (scale) => linkMarkerArrow({ scale: 2 * scale }),
    open: (scale) => linkMarkerArrowOpen({ scale: 2 * scale }),
    circle: (scale) => linkMarkerCircle({ scale }),
    diamond: (scale) => linkMarkerDiamond({ scale: 1.75 * scale }),
};

const markerOf = (arrowhead: unknown, scale: number): LinkMarker => (isArrowhead(arrowhead) && arrowhead !== 'none' ? MARKERS[arrowhead](scale) : 'none');

// The straight and orthogonal links have rounded corners.
const ROUNDED_CONNECTOR = { name: 'straight', args: { cornerType: 'cubic', cornerRadius: 20, cornerPreserveAspectRatio: true }} as const;

/** The router and the connector of a routing (the curve leaves the ends outwards: along the stub). */
function routeOf(routing: Routing): Pick<LinkRecord, 'router' | 'connector'> {
    switch (routing) {
        case 'straight':
            return { router: { name: 'normal' }, connector: ROUNDED_CONNECTOR };
        case 'orthogonal':
            return { router: { name: 'rightAngle', args: { useVertices: true }}, connector: ROUNDED_CONNECTOR };
        case 'smooth':
            return { router: { name: 'normal' }, connector: { name: 'curve', args: { sourceDirection: 'outwards', targetDirection: 'outwards' }}};
    }
}

/** A stroke width at the size of the link, to half a pixel. */
function scaled(width: number, style: CellStyle | undefined): number {
    const scale = isLineWidth(style?.lineWidth) ? LINE_WIDTH_SCALES[style.lineWidth] : 1;
    return Math.round(width * scale * 2) / 2;
}

// A path of the markup of a pipe or a conveyor: a stroke along the route.
const path = (selector: string) => ({ tagName: 'path', selector, attributes: { fill: 'none' }});

/** The part of the markup that is the line of the connection: a press on it adds a bend. */
export const lineSelectorOf = (kind: ConnectionKind): string => (kind === 'Conveyor' ? 'belt' : 'line');

/** How wide the connection is drawn (px), its outline included (a pipe's: its line and a border on each side). */
export function connectionWidthOf({ kind, style }: ConnectionData): number {
    switch (kind) {
        case 'Pipe':
            return scaled(PIPE_LINE, style) + 2 * outlineWidthPx(style?.outlineWidth);
        case 'Wire':
            return scaled(WIRE_LINE, style);
        case 'SignalLine':
            return SIGNAL_LINE;
        case 'Arrow':
            return scaled(ARROW_LINE, style);
        case 'Conveyor':
            return BELT_OUTLINE_WIDTH;
    }
}

/**
 * The look of the connection, from its data: a single line (a wire, a signal line, an arrow) by its `style`, a pipe
 * and a conveyor by their markup and attributes (more paths than a line); its router and connector.
 */
export function connectionLookOf(data: ConnectionData): Partial<Pick<LinkRecord, 'markup' | 'attrs' | 'style' | 'router' | 'connector'>> {
    const spec = CONNECTIONS[data.kind];
    const style = data.style;
    const route = routeOf(isRouting(data.routing) ? data.routing : spec.routing);
    switch (data.kind) {
        case 'Pipe':
            return {
                ...route,
                markup: [path('wrapper'), path('outline'), path('line'), path('flow')],
                attrs: {
                    ...linkStyle({ color: style?.color || PIPE_COLOR, width: scaled(PIPE_LINE, style), linecap: 'square', linejoin: 'round', wrapperWidth: WIDE_WRAPPER_WIDTH }),
                    outline: {
                        connection: true,
                        stroke: style?.outline || PIPE_OUTLINE,
                        strokeWidth: connectionWidthOf(data),
                        strokeLinejoin: 'round',
                        // Reaching under the element it connects to: no gap at a slanted or round side.
                        strokeLinecap: 'square',
                    },
                    // The dashes of the flowing liquid: shown and moving in run mode while it flows.
                    flow: { connection: true, class: data.flowing === true ? 'scada-flow is-flowing' : 'scada-flow', stroke: '#ffffff', strokeWidth: scaled(PIPE_FLOW, style), strokeDasharray: '6 18', strokeLinecap: 'round', pointerEvents: 'none' },
                },
            };
        case 'Wire':
            return {
                ...route,
                style: {
                    // Live (energized) in run mode: the plant sets it during a run, and the run puts it back at its end.
                    color: data.flowing === true ? 'var(--shape-wire-live)' : style?.color || 'var(--shape-wire)',
                    width: scaled(WIRE_LINE, style),
                    linecap: 'round',
                    linejoin: 'round',
                    wrapperWidth: WRAPPER_WIDTH,
                },
            };
        case 'SignalLine':
            return { ...route, style: { color: style?.color || 'var(--shape-signal-line)', width: SIGNAL_LINE, dasharray: '4 3', wrapperWidth: WRAPPER_WIDTH }};
        case 'Arrow': {
            const scale = LINE_WIDTH_SCALES[isLineWidth(style?.lineWidth) ? style.lineWidth : 'normal'];
            return {
                ...route,
                style: {
                    color: style?.color || LABEL_COLOR,
                    width: scaled(ARROW_LINE, style),
                    linecap: 'round',
                    linejoin: 'round',
                    sourceMarker: markerOf(data.sourceArrowhead ?? 'none', scale),
                    targetMarker: markerOf(data.targetArrowhead ?? 'arrow', scale),
                    wrapperWidth: WRAPPER_WIDTH,
                },
            };
        }
        case 'Conveyor':
            return {
                ...route,
                markup: [path('wrapper'), path('outline'), path('belt'), path('cleats')],
                attrs: {
                    wrapper: linkStyleWrapper({ linecap: 'square', linejoin: 'round', wrapperWidth: WIDE_WRAPPER_WIDTH }),
                    outline: { connection: true, stroke: style?.outline || 'var(--shape-belt-outline)', strokeWidth: BELT_OUTLINE_WIDTH, strokeLinejoin: 'round', strokeLinecap: 'square' },
                    belt: linkStyleLine({ color: style?.color || 'var(--shape-belt)', width: BELT_WIDTH, linecap: 'square', linejoin: 'round' }),
                    cleats: { connection: true, class: data.plant?.power ? 'scada-cleats is-running' : 'scada-cleats', stroke: style?.accent || 'var(--shape-belt-cleat)', strokeWidth: BELT_WIDTH, strokeDasharray: CLEAT_PATTERN.join(' '), pointerEvents: 'none' },
                },
            };
    }
}

/** The record of a connection with its look computed from its data: every write of a connection's data goes through it. */
export function withConnectionLook<T extends { readonly data?: unknown }>(record: T): T {
    return isConnectionData(record.data) ? { ...record, ...connectionLookOf(record.data) } : record;
}
