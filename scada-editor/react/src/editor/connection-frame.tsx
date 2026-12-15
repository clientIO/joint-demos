import { useContext, useEffect } from 'react';
import { dia } from '@joint/plus';
import { useCellId, useCells, useIsCellSelected, useLinkLayout, usePaper, useSelectionCollection, type CellRecord, type Computed } from '@joint/react-plus';
import { connectionWidthOf, lineSelectorOf, type ConnectionData, type ConnectionKind } from '../connections/connections';
import { connectionTools } from './connection-tools';
import { HoveredCellContext } from './hovered-cell';
import { useIsLocked } from './locks';

/*
 * What the editor adds to a connection, rendered by React into the first group of its markup - behind its line: its
 * outline along its route when it is hovered or selected, and the handles of the one selected alone.
 */

// How far the outline reaches out of the connection on each side (px).
const OUTLINE_REACH = 3;

/** The outline of the connection: a wider line behind it. */
function Outline({ width, isSelected }: { readonly width: string; readonly isSelected: boolean }) {
    const layout = useLinkLayout();
    return <path d={layout?.d} className={isSelected ? 'scada-connection-outline' : 'scada-connection-outline is-hover'} style={{ strokeWidth: `calc(${width} + ${2 * OUTLINE_REACH}px)` }} />;
}

const selectIsAlone = (cells: ReadonlyArray<Computed<CellRecord>>): boolean => cells.length === 1;

/**
 * The handles of the selected connection, if nothing else is selected. There is no React component for link tools:
 * JointJS's own are put on the view - rendered already, this is rendered in it.
 */
function Handles({ kind }: { readonly kind: ConnectionKind }) {
    const id = useCellId();
    const { paper } = usePaper();
    const { collection } = useSelectionCollection();
    const isAlone = useCells(collection, selectIsAlone);
    useEffect(() => {
        const view = paper?.findViewByModel(id);
        if (!isAlone || !view) {
            return;
        }
        const tools = new dia.ToolsView({ tools: connectionTools(lineSelectorOf(kind)) });
        view.addTools(tools);
        return () => {
            tools.remove();
        };
    }, [paper, id, isAlone, kind]);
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
            {(isSelected || isHovered) && <Outline width={connectionWidthOf(data)} isSelected={isSelected} />}
            {isSelected && <Handles kind={data.kind} />}
        </g>
    );
}
