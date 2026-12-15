import { createContext, useContext } from 'react';
import type { dia } from '@joint/plus';
import { useCellId, type CellId } from '@joint/react-plus';
import { isShapeData } from '../shapes/shape-data';

/*
 * The locked cells: while editing as if they weren't there - the pointer goes through them to what is below, nothing
 * connects to them, they are not selected. A locked group locks its members: it draws nothing itself, they are what
 * is clicked.
 */

/** What `lockedIdsOf()` reads of a cell. */
interface LockableCell {
    readonly id: CellId;
    readonly parent?: CellId;
    readonly data?: unknown;
}

const hasLock = (data: unknown): boolean => isShapeData(data) && data.locked === true;

/** The cell and its groups that are locked themselves, from the cell up. */
const locksOf = (cell: dia.Cell): dia.Cell[] => [cell, ...cell.getAncestors()].filter((level) => hasLock(level.get('data')));

/** Whether the cell is locked: itself, or a group it is in. */
export const isLocked = (cell: dia.Cell): boolean => locksOf(cell).length > 0;

/** What locks the cell: the outermost of itself and its groups that is locked (unlocked as a whole), if any. */
export const lockOwner = (cell: dia.Cell): dia.Cell | undefined => locksOf(cell).at(-1);

/** The ids of the locked cells: locked themselves, or in a locked group (at any depth). */
export function lockedIdsOf(cells: readonly LockableCell[]): readonly CellId[] {
    const locked = new Set<CellId>(cells.filter((cell) => hasLock(cell.data)).map((cell) => cell.id));
    // The members one level further in each time, until there are none.
    let count = 0;
    while (count !== locked.size) {
        count = locked.size;
        for (const { id, parent } of cells) {
            if (parent !== undefined && locked.has(parent)) {
                locked.add(id);
            }
        }
    }
    return [...locked];
}

/** The locked cells of the diagram: found once for all of them (see `DiagramCanvas`). */
export const LockedCellsContext = createContext<readonly CellId[]>([]);

/** Whether the cell being rendered (by `renderElement`, `renderLink`) is locked. */
export function useIsLocked(): boolean {
    const id = useCellId();
    return useContext(LockedCellsContext).includes(id);
}
