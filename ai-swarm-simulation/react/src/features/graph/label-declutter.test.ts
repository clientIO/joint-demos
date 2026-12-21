import { describe, expect, it } from 'vitest';
import { mutedLabelIds, wrapLabel, type LabelledNode } from './label-declutter';

const node = (id: string, x: number, y: number, influence: number, name = 'Harbor Transit Authority'): LabelledNode => ({ id, name, influence, x, y, diameter: 40 });

describe('label declutter', () => {
    it('mutes the less influential of two overlapping names', () => {
        const muted = mutedLabelIds([node('quiet', 60, 0, 0.3), node('loud', 0, 0, 0.9)], 1);
        expect([...muted]).toEqual(['quiet']);
    });

    it('keeps every name when they do not touch', () => {
        expect(mutedLabelIds([node('a', 0, 0, 0.5), node('b', 400, 0, 0.5), node('c', 0, 300, 0.5)], 1).size).toBe(0);
    });

    it('mutes more names when the labels are drawn bigger (zoomed out)', () => {
        const nodes = [node('a', 0, 0, 0.9), node('b', 150, 0, 0.5)];
        expect(mutedLabelIds(nodes, 1).size).toBe(0);
        expect(mutedLabelIds(nodes, 1.8).size).toBe(1);
    });

    it('mutes a name that runs under another node\'s disc', () => {
        const muted = mutedLabelIds([node('loud', 0, 0, 0.9, 'Ab'), node('below', 0, 52, 0.3, 'Ab')], 1);
        expect([...muted]).toEqual(['loud']);
    });

    it('declutters 10 000 names in well under a second', () => {
        const many = Array.from({ length: 10_000 }, (_, index) => node(`n${index}`, (index % 100) * 90, Math.floor(index / 100) * 70, (index % 7) / 7));
        const start = performance.now();
        const muted = mutedLabelIds(many, 1);
        expect(muted.size).toBeGreaterThan(0);
        expect(performance.now() - start).toBeLessThan(1000);
    });

    it('wraps a name into at most two lines, with an ellipsis when it does not fit', () => {
        expect(wrapLabel('Ana Ruiz', 116)).toBe('Ana Ruiz');
        expect(wrapLabel('Harbor Transit Authority', 116)).toBe('Harbor Transit\nAuthority');
        const long = wrapLabel('The Very Long Name of the Harbor City Transit Authority Board', 116).split('\n');
        expect(long).toHaveLength(2);
        expect(long[1].endsWith('…')).toBe(true);
        expect(long.every((line) => line.length <= 17)).toBe(true);
        expect(wrapLabel('Supercalifragilisticexpialidocious', 116).split('\n')[0].endsWith('…')).toBe(true);
    });
});
