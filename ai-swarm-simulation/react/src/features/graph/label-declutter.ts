/**
 * Node names are drawn below their discs; in a dense part of the world they
 * overlap. This decides which names to show: the most influential first, and
 * a name that would overlap one already shown, or another node's disc, is
 * muted (it reappears on hover or selection). Pure geometry on estimated label boxes, in graph units.
 */

/** A name wraps at this width at least, and at the disc's width times the factor for big discs. */
export const LABEL_MIN_WIDTH = 116;
export const LABEL_WIDTH_FACTOR = 1.8;
/** Gap between a disc and its name. */
export const LABEL_OFFSET = 8;
/** At the base 12px font: line height and the average width of one character. */
const LINE_HEIGHT = 15;
const AVERAGE_CHAR_WIDTH = 6.6;
const MAX_LINES = 2;
/** Breathing room between two shown names. */
const LABEL_GAP = 4;

/** What the declutter needs to know about a node. */
export interface LabelledNode {
    readonly id: string;
    readonly name: string;
    readonly influence: number;
    /** Top-left corner of the disc's bounding box, in graph units. */
    readonly x: number;
    readonly y: number;
    readonly diameter: number;
}

interface Box {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

/** The width a name wraps at for a disc of this diameter. */
export function labelWrapWidth(diameter: number): number {
    return Math.max(LABEL_MIN_WIDTH, diameter * LABEL_WIDTH_FACTOR);
}

/**
 * A name broken into at most two lines that fit `wrapWidth` (by the average
 * character width, not by measuring: names re-mount constantly under virtual
 * rendering, and measuring text each time stalls big worlds). A longer name
 * ends in an ellipsis; one very long word is cut.
 */
export function wrapLabel(name: string, wrapWidth: number): string {
    const maxChars = Math.max(4, Math.floor(wrapWidth / AVERAGE_CHAR_WIDTH));
    const lines: string[] = [];
    let line = '';
    for (const word of name.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (candidate.length <= maxChars) {
            line = candidate;
            continue;
        }
        if (line) lines.push(line);
        line = word;
        if (lines.length === MAX_LINES) break;
    }
    if (lines.length < MAX_LINES && line) lines.push(line);
    const isCut = lines.join(' ').length < name.trim().replace(/\s+/g, ' ').length;
    return lines
        .slice(0, MAX_LINES)
        .map((text, index, all) => {
            const isLast = index === all.length - 1;
            if (text.length > maxChars) return `${text.slice(0, maxChars - 1)}…`;
            return isLast && isCut ? `${text.slice(0, Math.max(0, maxChars - 1))}…` : text;
        })
        .join('\n');
}

/**
 * The estimated box of a node's name. `fontScale` is how much bigger than the
 * base 12px the name is drawn in graph units (names counter-scale with zoom).
 */
export function labelBox(node: LabelledNode, fontScale: number): Box {
    const lines = wrapLabel(node.name, labelWrapWidth(node.diameter)).split('\n');
    const width = Math.max(...lines.map((line) => line.length)) * AVERAGE_CHAR_WIDTH * fontScale;
    const centerX = node.x + node.diameter / 2;
    const top = node.y + node.diameter + LABEL_OFFSET;
    return { left: centerX - width / 2, top, right: centerX + width / 2, bottom: top + lines.length * LINE_HEIGHT * fontScale };
}

function discBox(node: LabelledNode): Box {
    return { left: node.x, top: node.y, right: node.x + node.diameter, bottom: node.y + node.diameter };
}

function overlaps(a: Box, b: Box, gap: number): boolean {
    return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap;
}

/** Grid cell size in graph units: about one label wide, so a box touches a handful of cells. */
const GRID_CELL = 160;

/** Boxes bucketed by grid cell, so a lookup checks its neighbours, not the whole world. */
class BoxGrid<Item extends { readonly box: Box }> {
    private readonly cells = new Map<string, Item[]>();

    private keys(box: Box, gap: number): string[] {
        const keys: string[] = [];
        for (let x = Math.floor((box.left - gap) / GRID_CELL); x <= Math.floor((box.right + gap) / GRID_CELL); x++) {
            for (let y = Math.floor((box.top - gap) / GRID_CELL); y <= Math.floor((box.bottom + gap) / GRID_CELL); y++) keys.push(`${x}:${y}`);
        }
        return keys;
    }

    add(item: Item): void {
        for (const key of this.keys(item.box, 0)) {
            const bucket = this.cells.get(key);
            if (bucket) bucket.push(item);
            else this.cells.set(key, [item]);
        }
    }

    some(box: Box, gap: number, test: (item: Item) => boolean): boolean {
        return this.keys(box, gap).some((key) => this.cells.get(key)?.some((item) => overlaps(box, item.box, gap) && test(item)) ?? false);
    }
}

/**
 * The ids whose names are muted: placed most influential first, a name
 * overlapping a shown name or any other node's disc (discs paint over names) is muted.
 */
export function mutedLabelIds(nodes: readonly LabelledNode[], fontScale: number): ReadonlySet<string> {
    const discs = new BoxGrid<{ readonly id: string; readonly box: Box }>();
    for (const node of nodes) discs.add({ id: node.id, box: discBox(node) });
    const shown = new BoxGrid<{ readonly box: Box }>();
    const muted = new Set<string>();
    for (const node of nodes.toSorted((a, b) => b.influence - a.influence || a.id.localeCompare(b.id))) {
        const box = labelBox(node, fontScale);
        const isCovered = discs.some(box, 0, (disc) => disc.id !== node.id);
        if (isCovered || shown.some(box, LABEL_GAP, () => true)) muted.add(node.id);
        else shown.add({ box });
    }
    return muted;
}
