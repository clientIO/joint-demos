import { createContext, type RefObject } from 'react';
import type { StencilApi } from '@joint/react-plus';
import type { dia } from '@joint/plus';

/**
 * The drag of the palette's stencil, for the canvas (a copy dragged with Cmd / Ctrl): the stencil renders its
 * children once the paper is there, so it can't be around the canvas - its drag is handed over by `StencilDragBridge`.
 * WORKAROUND (@joint/react-plus 4.3.5, https://github.com/clientIO/joint-plus/issues/1027): `useStencil()` works
 * only inside `<Stencil>`. Remove this with `StencilDragBridge`.
 */
export const StencilDragContext = createContext<RefObject<StencilApi['startCellDrag'] | null>>({ current: null });

/** Whether a press drags a copy: Cmd / Ctrl held. */
export function isDuplicateEvent(event: dia.Event): boolean {
    return Boolean(event.metaKey || event.ctrlKey);
}
