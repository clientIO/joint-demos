import { useSyncExternalStore } from 'react';

/**
 * The link under the pointer, outside React and Redux: hovering must not write
 * to the cells (or their saved copy), and only the two links whose answer
 * changes re-render.
 */
let hoveredId: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Marks a link as hovered (or none with `null`). */
export function setHoveredLink(id: string | null): void {
    if (id === hoveredId) return;
    hoveredId = id;
    for (const listener of listeners) listener();
}

/** True while this link is under the pointer. */
export function useIsLinkHovered(id: string): boolean {
    return useSyncExternalStore(subscribe, () => hoveredId === id);
}
