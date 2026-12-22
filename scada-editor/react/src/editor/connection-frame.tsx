import { useContext, useEffect } from 'react';
import { dia, highlighters } from '@joint/plus';
import { useCellId, useCells, useIsCellSelected, usePaper, useSelectionCollection, type CellRecord, type Computed } from '@joint/react-plus';
import { connectionWidthOf, lineSelectorOf, type ConnectionData, type ConnectionKind } from '../connections/connections';
import { connectionTools } from './connection-tools';
import { HoveredCellContext } from './hovered-cell';
import { useIsLocked } from './locks';

/*
 * What the editor adds to a connection: its outline along its route when it is hovered or selected, and the handles of
 * the one selected alone - both JointJS's own (a highlighter and link tools) put on its view.
 */

// How far the outline reaches out of the connection on each side (px).
const OUTLINE_REACH = 3;
const OUTLINE_ID = 'scada-connection-outline';

const selectIsSingleSelection = (cells: ReadonlyArray<Computed<CellRecord>>): boolean => cells.length === 1;

/**
 * The handles of the selected connection, if nothing else is selected. There is no React component for link tools:
 * JointJS's own are put on the view - rendered already, this is rendered in it.
 */
function Handles({ kind }: { readonly kind: ConnectionKind }) {
    const id = useCellId();
    const { paper } = usePaper();
    const { collection } = useSelectionCollection();
    const isSingleSelection = useCells(collection, selectIsSingleSelection);
    useEffect(() => {
        const view = paper?.findViewByModel(id);
        if (!isSingleSelection || !view) {
            return;
        }
        const tools = new dia.ToolsView({ tools: connectionTools(lineSelectorOf(kind)) });
        view.addTools(tools);
        return () => {
            tools.remove();
        };
    }, [paper, id, isSingleSelection, kind]);
    return null;
}

/**
 * The outline of a hovered or selected connection: a wider stroke along its route behind its paths (the first child of
 * its view), its color in `canvas.css`. A stroke highlighter, not a mask: the mask takes the width of the line from its
 * `stroke-width` attribute, and the line drawn by the `style` of a link has its width inline. Mounted only while shown,
 * so the other connections do not follow the paper.
 */
function Outline({ width, isSelected }: { readonly width: number; readonly isSelected: boolean }) {
    const id = useCellId();
    const { paper } = usePaper();
    useEffect(() => {
        const view = paper?.findViewByModel(id);
        if (!view) {
            return;
        }
        highlighters.stroke.add(view, 'root', OUTLINE_ID, {
            layer: null,
            z: 0,
            attrs: { class: isSelected ? 'scada-connection-outline' : 'scada-connection-outline is-hover', strokeWidth: width },
        });
        return () => {
            highlighters.stroke.remove(view, OUTLINE_ID);
        };
    }, [paper, id, isSelected, width]);
    return null;
}

/** The outline and the handles of a connection while editing (the `renderLink` of the canvas). */
export function ConnectionFrame(data: ConnectionData) {
    const id = useCellId();
    const isLocked = useIsLocked();
    const isSelected = useIsCellSelected();
    const isHovered = useContext(HoveredCellContext) === id;
    return (
        <g className="scada-connection-frame" data-locked={isLocked ? true : undefined}>
            {(isSelected || isHovered) && (
                <Outline width={connectionWidthOf(data) + 2 * OUTLINE_REACH} isSelected={isSelected} />
            )}
            {isSelected && <Handles kind={data.kind} />}
        </g>
    );
}
