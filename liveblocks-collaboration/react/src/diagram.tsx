import { useRef } from 'react';
import { GraphProvider, HTMLBox, Paper, type IncrementalCellsChange } from '@joint/react';
import { shallow } from '@liveblocks/client';
import { useMutation, useStorage } from '@liveblocks/react/suspense';
import { LINK_STYLE, SIZE, createElement, type ElementCell, type LinkCell, type LinkEnd } from './collaboration';
import { Cursors } from './cursors';

export function Diagram({ name }: { name: string }) {
    // The stored cells are the controlled state of the graph. `shallow` keeps
    // the same array while no cell has changed.
    const cells = useStorage((root) => Object.values(root.cells), shallow);

    // The ids of every cell that came from the storage.
    const known = useRef(new Set<string>());
    for (const cell of cells) known.current.add(cell.id);

    // Write what the user changed in the graph back to the storage: the
    // elements moved, and the links connected and removed.
    const save = useMutation(({ storage }, { added, changed, removed }: IncrementalCellsChange<ElementCell, LinkCell>) => {
        const stored = storage.get('cells');
        const exists = (end: LinkEnd) => !('id' in end) || stored.has(end.id);
        const write = (cell: ElementCell | LinkCell) => {
            if (cell.type === 'element') {
                // Skip the elements someone else has removed in the meantime.
                if (stored.has(cell.id)) stored.set(cell.id, cell);
                return;
            }
            // Skip the links whose element someone else has removed.
            if (!exists(cell.source) || !exists(cell.target)) return;
            const { id, type, source, target } = cell;
            stored.set(id, { id, type, source, target, style: LINK_STYLE });
        };
        // The cells of the storage are reported as added too (the first time
        // with the first change of the user). Only a link the user connected
        // is new.
        for (const cell of added.values()) {
            if (cell.type === 'link' && !known.current.has(cell.id)) write(cell);
        }
        for (const cell of changed.values()) {
            // Skip the links someone else has removed in the meantime.
            if (cell.type === 'link' && known.current.has(cell.id) && !stored.has(cell.id)) continue;
            write(cell);
        }
        for (const id of removed) stored.delete(String(id));
    }, []);

    // To add or remove an element, change the storage. The graph of everyone
    // in the room, yours included, follows.
    const addElement = useMutation(({ storage }, x: number, y: number) => {
        const id = Math.random().toString(36).slice(2);
        storage.get('cells').set(id, createElement(id, x - SIZE.width / 2, y - SIZE.height / 2, name));
    }, [name]);

    // Remove the element together with its links, so that no one sees a link
    // without its element.
    const removeElement = useMutation(({ storage }, id: string) => {
        const stored = storage.get('cells');
        for (const cell of stored.values()) {
            const linked = (end: LinkEnd) => 'id' in end && end.id === id;
            if (cell.type === 'link' && (linked(cell.source) || linked(cell.target))) stored.delete(cell.id);
        }
        stored.delete(id);
    }, []);

    return (
        <GraphProvider cells={cells} onIncrementalCellsChange={save}>
            <Paper
                className="paper"
                background={{ color: '#f8fafc' }}
                drawGrid={false}
                defaultLink={{ style: LINK_STYLE }}
                renderElement={({ label }) => (
                    <HTMLBox useModelGeometry className="box">{label}</HTMLBox>
                )}
                onBlankPointerDblClick={({ x, y }) => addElement(x, y)}
                onElementPointerDblClick={({ id }) => removeElement(String(id))}
            />
            <Cursors />
        </GraphProvider>
    );
}
