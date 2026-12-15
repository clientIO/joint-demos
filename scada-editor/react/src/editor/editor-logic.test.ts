import { describe, expect, it } from 'vitest';
import { busbarMinWidth } from '../shapes/electrical/electrical';
import { specOf } from '../shapes/registry';
import type { ConnectionKind } from '../connections/connections';
import { acceptsConnection } from './connection-rules';
import { memberCountOf } from './group-levels';
import { lockedIdsOf } from './locks';
import { connectedPortsOf } from './selectors';

const cells = [
    { id: 'g', type: 'element', data: { kind: 'Group' } },
    { id: 'a', type: 'element', parent: 'g', data: { kind: 'Pump' } },
    { id: 'b', type: 'element', parent: 'g', data: { kind: 'Pump' } },
    { id: 'l', type: 'link', parent: 'g', source: { id: 'a', port: 'out' }, target: { id: 'bus', port: 'top4' }, data: { kind: 'Pipe' } },
    { id: 'm', type: 'link', source: { id: 'bus', port: 'bottom2' }, target: { x: 0, y: 0 }, data: { kind: 'Wire' } },
];

/** Whether a connection of the kind may connect to a new shape of the other kind. */
function accepts(connection: ConnectionKind, kind: string, port?: string): boolean {
    const spec = specOf(kind);
    if (!spec) {
        throw new Error(`No shape ${kind}`);
    }
    return acceptsConnection(connection, { ...spec.defaults, kind: spec.kind }, spec.size, port);
}

describe('the editor', () => {
    it('counts the elements of a group, not its links', () => {
        expect(memberCountOf(cells, 'g')).toBe(2);
        expect(memberCountOf(cells, 'a')).toBe(0);
    });

    it('lists the ports links are connected to', () => {
        expect(connectedPortsOf(cells, 'bus')).toBe('bottom2 top4');
        expect(connectedPortsOf(cells, 'a')).toBe('out');
        expect(connectedPortsOf(cells, 'none')).toBe('');
    });

    it('keeps a busbar long enough for its last connected tap', () => {
        expect(busbarMinWidth([])).toBe(120);
        expect(busbarMinWidth(['left', 'right', 'top1'])).toBe(120);
        expect(busbarMinWidth(['top4', 'bottom19'])).toBe(1520);
    });

    it('locks the members of a locked group, at any depth', () => {
        const nested = [
            { id: 'pump', parent: 'inner', data: { kind: 'Pump' } },
            { id: 'inner', parent: 'outer', data: { kind: 'Group' } },
            { id: 'outer', data: { kind: 'Group', locked: true } },
            { id: 'image', data: { kind: 'CustomImage', locked: true } },
            { id: 'free', data: { kind: 'Pump' } },
        ];
        expect([...lockedIdsOf(nested)].sort()).toEqual(['image', 'inner', 'outer', 'pump']);
        expect(lockedIdsOf(cells)).toEqual([]);
    });

    it('connects a pipe to a pipe stub, or to a side of a shape without any', () => {
        expect(accepts('Pipe', 'Pump', 'left')).toBe(true);
        expect(accepts('Pipe', 'Pump')).toBe(false);
        expect(accepts('Pipe', 'Boiler')).toBe(true);
        expect(accepts('Pipe', 'Transformer')).toBe(false);
        expect(accepts('Pipe', 'Transformer', 'in')).toBe(false);
    });

    it('connects a wire to a terminal only', () => {
        expect(accepts('Wire', 'Transformer', 'in')).toBe(true);
        expect(accepts('Wire', 'Transformer')).toBe(false);
        expect(accepts('Wire', 'Pump', 'left')).toBe(false);
    });

    it('connects a signal line, an arrow and a conveyor to the body', () => {
        expect(accepts('SignalLine', 'Pump')).toBe(true);
        expect(accepts('SignalLine', 'Pump', 'left')).toBe(false);
        expect(accepts('Arrow', 'Pump')).toBe(true);
        expect(accepts('Conveyor', 'Boiler')).toBe(true);
        expect(accepts('Conveyor', 'Transformer')).toBe(false);
    });

    it('connects only an arrow to a label, nothing to the background', () => {
        expect(accepts('Arrow', 'Label')).toBe(true);
        expect(accepts('Pipe', 'Label')).toBe(false);
        for (const kind of ['Screen', 'Group', 'Rectangle', 'Ellipse']) {
            expect(accepts('Arrow', kind)).toBe(false);
        }
    });
});
