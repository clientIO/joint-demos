import { useContext, useEffect, useRef } from 'react';
import { useGraph, useOnPaperEvents, usePaperScroller, useSelectionCollection, useStencil } from '@joint/react-plus';
import { dia } from '@joint/plus';
import { isShapeData } from '../shapes/shape-data';
import { clickTarget, toggledSelection } from './group-levels';
import { nextTag, seriesOf } from './new-cells';
import { PAPER_ID } from './paper-id';
import { isDuplicateEvent, StencilDragContext } from './stencil-drag';
import { usePreferences } from './preferences';

/*
 * The pointer on the canvas while editing, beyond the diagram's own (a click selects the cell, a drag of the blank
 * canvas pans it, a drag with Shift selects a region):
 * - a click on a member of a group selects the group, a click on a member of the selected group the member (one
 *   level further in); with Shift or Cmd / Ctrl the cell of the level of the selection added or removed;
 * - *Move selected shapes only*: a press on a shape not selected (nor the group it would move) pans the canvas;
 * - a drag with Cmd / Ctrl drags a copy of what the press moves (the shape, or the group it is in with its members;
 *   the connection, detached from what it connected); the original stays where it is, connected.
 */

/**
 * Hands the drag of the stencil it is in over to the canvas (see `StencilDragContext`).
 * WORKAROUND (@joint/react-plus 4.3.5, https://github.com/clientIO/joint-plus/issues/1027): `useStencil()` works
 * only inside `<Stencil>`, which can't be around the canvas, so this renders nothing in it but the hand-over. Remove
 * it once the drag of a stencil can be reached from outside of it (as a paper by `usePaper(id)`).
 */
export function StencilDragBridge() {
    const { startCellDrag } = useStencil();
    const dragRef = useContext(StencilDragContext);
    useEffect(() => {
        dragRef.current = startCellDrag;
        return () => {
            dragRef.current = null;
        };
    }, [dragRef, startCellDrag]);
    return null;
}

/** The IDs of the shapes of the graph. */
function tagsOf(graph: dia.Graph): string[] {
    return graph.getCells().flatMap((cell) => {
        const data: unknown = cell.get('data');
        return isShapeData(data) && data.tag ? [data.tag] : [];
    });
}

/** The cell's data with an ID of its own: the next one of its series not used yet (none if it had none). */
function withFreeTag(cell: dia.Cell, usedTags: string[]): void {
    const data: unknown = cell.get('data');
    if (!isShapeData(data) || !data.tag) {
        return;
    }
    const tag = nextTag(seriesOf(data.tag) ?? 'ID', usedTags);
    usedTags.push(tag);
    cell.set('data', { ...data, tag });
}

/** What a press on the view moves: the element or the group it is in, the link. */
function movedBy(view: dia.CellView): dia.CellView | null {
    return view instanceof dia.ElementView ? view.getDelegatedView() : view;
}

/** A copy of the cell to drag: out of its group, a link detached at its ends where they are drawn. */
function copyToDrag(view: dia.CellView, graph: dia.Graph): dia.Cell {
    const copy = view.model.clone();
    copy.unset('parent');
    withFreeTag(copy, tagsOf(graph));
    if (view instanceof dia.LinkView && copy.isLink()) {
        copy.source(view.sourcePoint.toJSON());
        copy.target(view.targetPoint.toJSON());
    }
    return copy;
}

/**
 * The members of a copied group and the links between them, added to the copy of the group dropped: where they are
 * in the group, with IDs of their own. A copy of anything else has none.
 * WORKAROUND (@joint/core 4.3.5, https://github.com/clientIO/joint/issues/3534): no public API hands a press over to
 * another view, so the copy is dragged through the stencil, and the stencil drags one cell centred on the pointer. A
 * group draws nothing, so the copy of a group is not seen while it is dragged, and it lands centred on the pointer
 * (the TypeScript version moves the whole copy, grabbed where it was pressed). Add the whole copy to the graph and
 * hand the press over to it once there is an API for it.
 */
function addMembersOfCopy(original: dia.Cell, copy: dia.Cell, graph: dia.Graph): void {
    if (!original.isElement() || !copy.isElement() || original.getEmbeddedCells().length === 0) {
        return;
    }
    const clones = graph.cloneSubgraph(graph.getSubgraph([original], { deep: true }), { deep: true });
    const groupId = clones[original.id].id;
    const members = Object.values(clones).filter((clone) => clone.id !== groupId);
    const { x: dx, y: dy } = copy.position().difference(original.position());
    const usedTags = tagsOf(graph);
    const children: dia.Cell[] = [];
    for (const member of members) {
        if (member.get('parent') === groupId) {
            member.unset('parent');
            children.push(member);
        }
        if (member.isElement()) {
            const { x, y } = member.position();
            member.position(x + dx, y + dy);
        } else if (member.isLink()) {
            member.translate(dx, dy);
            const source = member.source();
            const target = member.target();
            if (source.id === groupId) {
                member.source({ ...source, id: copy.id });
            }
            if (target.id === groupId) {
                member.target({ ...target, id: copy.id });
            }
        }
        withFreeTag(member, usedTags);
    }
    graph.addCells(members);
    copy.embed(children);
}

/** Whether the cell is the screen of the diagram. */
function isScreenCell(cell: dia.Cell): boolean {
    const data: unknown = cell.get('data');
    return isShapeData(data) && data.kind === 'Screen';
}

/** The pointer on the canvas while editing (see above). */
export function EditInteractions() {
    const { graph } = useGraph();
    const { collection, selectCells } = useSelectionCollection();
    const { startPaperPan } = usePaperScroller(PAPER_ID);
    const stencilDrag = useContext(StencilDragContext);
    const [preferences] = usePreferences();
    // The selection when the cell was pressed: what its click selects depends on it (the diagram's own click has
    // selected the cell by then).
    const selectedAtPress = useRef<readonly dia.Cell[]>([]);
    // A press with Cmd / Ctrl not moved yet: a click with it is a click (it adds to the selection).
    const duplicatePress = useRef<dia.CellView | null>(null);

    const onPress = (view: dia.CellView, event: dia.Event) => {
        selectedAtPress.current = collection.toArray();
        duplicatePress.current = null;
        // A copy of anything but the screen (one per diagram at most).
        if (isDuplicateEvent(event) && !isScreenCell(view.model)) {
            view.preventDefaultInteraction(event);
            duplicatePress.current = view;
            return;
        }
        if (!preferences.moveSelectedOnly) {
            return;
        }
        const moved = movedBy(view);
        if (moved && collection.has(moved.model)) {
            return;
        }
        view.preventDefaultInteraction(event);
        startPaperPan(event);
    };

    /**
     * The first move of a press with Cmd / Ctrl: a copy of what it moves dragged from now on (selected when dropped, as
     * anything dropped from the stencil).
     */
    const onMove = (view: dia.CellView, event: dia.Event) => {
        if (duplicatePress.current !== view) {
            return;
        }
        duplicatePress.current = null;
        const moved = movedBy(view);
        if (!moved) {
            return;
        }
        stencilDrag.current?.(copyToDrag(moved, graph), event, {
            onCellDrop: ({ model }) => addMembersOfCopy(moved.model, model, graph),
        });
    };

    // After the diagram's own `cell:pointerclick` (the core triggers `element:` / `link:pointerclick` after it).
    const onClick = (view: dia.CellView, event: dia.Event) => {
        const before = selectedAtPress.current;
        const { model } = view;
        if (event.shiftKey || event.metaKey || event.ctrlKey) {
            selectCells([...toggledSelection(before, model)]);
            return;
        }
        // Selected already (alone, or among others to move them together): the selection as it was.
        const target = clickTarget(before, model);
        selectCells(target ? [target] : [...before]);
    };

    useOnPaperEvents(PAPER_ID, {
        'element:pointerdown': onPress,
        'link:pointerdown': onPress,
        'element:pointermove': onMove,
        'link:pointermove': onMove,
        'element:pointerclick': onClick,
        'link:pointerclick': onClick,
    });
    return null;
}
