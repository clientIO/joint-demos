import { useContext, useState, type ReactNode } from 'react';
import { ElementOverlay, useCells, useOnPaperEvents, useSelectionCollection, type CellId, type CellRecord, type Computed } from '@joint/react-plus';
import { isShapeData } from '../shapes/shape-data';
import { clickTarget } from './group-levels';
import { HoveredCellContext } from './hovered-cell';
import { PAPER_ID, SELECTION_PADDING } from './paper-id';

/*
 * The cell under the pointer while editing is framed as a selected one, faintly: what a click selects - the cell, the
 * group it is in, a member of the selected group (see `clickTarget()`). A connection draws its own outline (see
 * `ConnectionFrame`).
 */

/** Follows the pointer over the cells of the canvas: the hovered one for the frames below. */
export function HoveredCellProvider({ isActive, children }: { readonly isActive: boolean; readonly children: ReactNode }) {
    const { collection } = useSelectionCollection();
    const [hoveredId, setHoveredId] = useState<CellId | null>(null);
    useOnPaperEvents(PAPER_ID, {
        onCellMouseEnter: ({ model }) => setHoveredId(clickTarget(collection.toArray(), model)?.id ?? null),
        onCellMouseLeave: () => setHoveredId(null),
        // Clicked: selected now, with the frame of the selection.
        onCellPointerClick: () => setHoveredId(null),
    });
    return <HoveredCellContext value={isActive ? hoveredId : null}>{children}</HoveredCellContext>;
}

// By `useCells`: the hovered cell may be gone (deleted under the pointer) - no size, no frame.
const selectSize = (cell: Computed<CellRecord> | undefined) => (cell?.type === 'element' ? cell.size : undefined);
const selectIsGroup = (cell: Computed<CellRecord> | undefined): boolean => isShapeData(cell?.data) && cell.data.kind === 'Group';

/** The frame of the hovered shape or group: around its size, turned with it. */
export function HoverFrame() {
    const id = useContext(HoveredCellContext);
    const size = useCells(id, selectSize);
    const isGroup = useCells(id, selectIsGroup);
    if (id === null || !size) {
        return null;
    }
    return (
        <ElementOverlay cell={id} position="center" origin="center" rotateWithElement scaleWithPaper className="scada-hover">
            <div
                className={isGroup ? 'scada-hover-frame scada-group-frame' : 'scada-hover-frame'}
                style={{ width: size.width + 2 * SELECTION_PADDING, height: size.height + 2 * SELECTION_PADDING }}
            />
        </ElementOverlay>
    );
}
