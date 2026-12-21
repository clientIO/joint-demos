import { useCallback } from 'react';
import { usePaperScroller } from '@joint/react-plus';

/**
 * How the camera frames the world. `contentMargin` is in graph units, so it
 * shrinks on screen as a big world zooms out; the fit therefore re-runs with a
 * margin that keeps at least SCREEN_MARGIN_PX clear of the legend chips and the
 * zoom buttons at the edges, and covers the names hanging below the discs.
 */
const FIT_OPTIONS = { useModelGeometry: true, maxScale: 1.1, contentMargin: 72 } as const;
const SCREEN_MARGIN_PX = 64;
/** Each pass moves the margin closer to SCREEN_MARGIN_PX on screen; two land within a few pixels. */
const FIT_PASSES = 2;

/** Fits the whole world into view with a margin measured on screen, whatever the zoom ends up being. */
export function useFitWorld(): () => void {
    const { zoomToFit, paperScroller } = usePaperScroller();
    return useCallback(() => {
        // The layout moves nodes every frame; grow the canvas around where they are now first,
        // or a world that spread past the canvas edge cannot be scrolled into the middle.
        paperScroller?.adjustPaper();
        zoomToFit(FIT_OPTIONS);
        if (!paperScroller) return;
        for (let pass = 0; pass < FIT_PASSES; pass++) {
            const margin = SCREEN_MARGIN_PX / paperScroller.zoom();
            if (margin <= FIT_OPTIONS.contentMargin) return;
            zoomToFit({ ...FIT_OPTIONS, contentMargin: margin });
        }
    }, [zoomToFit, paperScroller]);
}
