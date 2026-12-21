import type { ReactNode } from 'react';
import { usePaperScrollerViewport } from '@joint/react-plus';
import { FAR_ZOOM, IsFarViewContext } from './level-of-detail-context';

/**
 * Tells every node whether the view is zoomed out far. The selector returns a
 * boolean, so panning and zooming re-render nothing until the threshold is
 * crossed; then every mounted node switches its detail once.
 */
export function LevelOfDetail({ children }: { readonly children: ReactNode }) {
    const isFar = usePaperScrollerViewport((viewport) => viewport.zoom < FAR_ZOOM);
    return <IsFarViewContext value={isFar}>{children}</IsFarViewContext>;
}
