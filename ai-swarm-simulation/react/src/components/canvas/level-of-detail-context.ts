import { createContext, useContext } from 'react';

/**
 * Below this zoom a node is a few pixels wide: its name, initials and badges
 * are unreadable, so nodes draw only their disc (one SVG element instead of
 * up to ten), which keeps a world of thousands smooth when zoomed out.
 */
export const FAR_ZOOM = 0.45;

export const IsFarViewContext = createContext(false);

/** True while the canvas is zoomed out past `FAR_ZOOM`: render the simple node. */
export function useIsFarView(): boolean {
    return useContext(IsFarViewContext);
}
