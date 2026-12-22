import { Navigator, type NavigatorElementStyleCallback, type NavigatorLinkStyleCallback, type NavigatorOptions } from '@joint/react-plus';
import { isConnectionData, lineSelectorOf } from '../connections/connections';
import { isShapeData } from '../shapes/shape-data';
import { ANCHOR_NAMESPACE } from './grid-side-anchor';
import { PAPER_ID } from './paper-id';
import './minimap.css';

/*
 * The paper of the minimap takes the default anchors of the canvas, not its anchors: the links at a side anchored by
 * the grid (`gridSide`) need them too.
 */
const MINIMAP_OPTIONS: NavigatorOptions = { paperOptions: { anchorNamespace: ANCHOR_NAMESPACE }};

// The elements in the minimap: plain blocks in one tone (in both color schemes).
const MINIMAP_ELEMENT_FILL = '#a7b0b8';
// The screen in the minimap: its area tinted this much of its color, its frame this wide.
const MINIMAP_SCREEN_TINT = '12%';
const MINIMAP_SCREEN_STROKE_WIDTH = 1.5;
// A connection without a width of its own in the minimap.
const MINIMAP_LINK_WIDTH = 1;
// The minimap sets the styles it returns and never clears them: a block hidden once (locked) is shown again so.
const SHOWN = { display: '' };

/**
 * The minimap: the elements as plain blocks, the screen as a tinted frame (what run mode shows), the locked ones (a
 * background) and the groups (no drawing) left out.
 */
const MINIMAP_STYLE: NavigatorElementStyleCallback<unknown> = ({ record }) => {
    if (!isShapeData(record.data)) {
        return { ...SHOWN, fill: MINIMAP_ELEMENT_FILL, stroke: 'none' };
    }
    if (record.data.locked === true || record.data.kind === 'Group') {
        return { display: 'none' };
    }
    if (record.data.kind === 'Screen') {
        return { ...SHOWN, fill: `color-mix(in srgb, var(--shape-screen) ${MINIMAP_SCREEN_TINT}, transparent)`, stroke: 'var(--shape-screen)', strokeWidth: MINIMAP_SCREEN_STROKE_WIDTH };
    }
    return { ...SHOWN, fill: MINIMAP_ELEMENT_FILL, stroke: 'none' };
};

/**
 * A connection in the minimap: its line in its color and width (inline, as the `style` of a link and `linkStyle()`
 * draw it), scaled down with the diagram.
 */
const MINIMAP_LINK_STYLE: NavigatorLinkStyleCallback<unknown> = ({ model, record }) => {
    const selector = isConnectionData(record.data) ? lineSelectorOf(record.data.kind) : 'line';
    const stroke: unknown = model.attr([selector, 'style', 'stroke']);
    const strokeWidth: unknown = model.attr([selector, 'style', 'strokeWidth']);
    return {
        stroke: typeof stroke === 'string' && stroke !== '' ? stroke : MINIMAP_ELEMENT_FILL,
        strokeWidth: typeof strokeWidth === 'number' ? strokeWidth : MINIMAP_LINK_WIDTH,
        // The library draws the links of the minimap 1px wide at any zoom: a pipe is as wide as on the canvas, scaled.
        vectorEffect: 'none',
    };
};

/** The minimap of the canvas, in its corner. */
export function Minimap() {
    return (
        <div className="scada-minimap absolute right-4 bottom-4 z-20 overflow-hidden rounded-lg border border-rule shadow-[var(--shadow-panel)]">
            <Navigator paper={PAPER_ID} elementStyle={MINIMAP_STYLE} linkStyle={MINIMAP_LINK_STYLE} options={MINIMAP_OPTIONS} className="h-[150px] w-[220px]" aria-label="Minimap" />
        </div>
    );
}
