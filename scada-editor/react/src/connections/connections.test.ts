import { describe, expect, it } from 'vitest';
import { connectionLookOf, connectionWidthOf } from './connections';

/** How long an arrowhead is along the line (px): none - 0. */
const lengthOf = (marker: unknown): number => (typeof marker === 'object' && marker !== null && 'length' in marker && typeof marker.length === 'number' ? marker.length : 0);

describe('the connections', () => {
    it('draws an arrow with no arrowhead at its start and an arrow at its end, larger on a thicker arrow', () => {
        const arrow = connectionLookOf({ kind: 'Arrow' }).style;
        const thick = connectionLookOf({ kind: 'Arrow', style: { lineWidth: 'thick' }}).style;
        expect(arrow?.sourceMarker).toBe('none');
        expect(lengthOf(arrow?.targetMarker)).toBeGreaterThan(0);
        expect(lengthOf(thick?.targetMarker)).toBeGreaterThan(lengthOf(arrow?.targetMarker));
    });

    it('draws no arrowhead at the end where none is picked', () => {
        expect(connectionLookOf({ kind: 'Arrow', targetArrowhead: 'none' }).style?.targetMarker).toBe('none');
    });

    it('draws a wire in the live color while the plant energizes it, in its own color otherwise', () => {
        expect(connectionLookOf({ kind: 'Wire', flowing: true, style: { color: 'red' }}).style?.color).toBe('var(--shape-wire-live)');
        expect(connectionLookOf({ kind: 'Wire', style: { color: 'red' }}).style?.color).toBe('red');
    });

    it('counts the borders of a pipe in its width', () => {
        expect(connectionWidthOf({ kind: 'Pipe' })).toBe(14);
        expect(connectionWidthOf({ kind: 'Pipe', style: { outlineWidth: 'thick', lineWidth: 'thick' }})).toBe(21);
    });
});
