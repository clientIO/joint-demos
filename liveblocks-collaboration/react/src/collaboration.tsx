import { useEffect, type ReactNode } from 'react';
import { LiveMap } from '@liveblocks/client';
import { ClientSideSuspense, LiveblocksProvider, RoomProvider, useStorage } from '@liveblocks/react/suspense';

export type ElementCell = {
    id: string;
    type: 'element';
    position: { x: number; y: number };
    size: { width: number; height: number };
    data: { label: string };
    portStyle: typeof PORT_STYLE;
    portMap: typeof PORT_MAP;
};

// A link end: a port of an element, or a point while the link is dragged.
export type LinkEnd = { id: string; port: string } | { x: number; y: number };

export type LinkCell = {
    id: string;
    type: 'link';
    source: LinkEnd;
    target: LinkEnd;
    style: typeof LINK_STYLE;
};

export type Cell = ElementCell | LinkCell;

export type Cursor = { x: number; y: number };

// The data of a room. Storage: the shared document the diagram is drawn from,
// every cell by its id. Presence: live, per-person state that is not stored.
declare global {
    interface Liveblocks {
        Storage: { cells: LiveMap<string, Cell> };
        Presence: { name: string; color: string; cursor: Cursor | null };
    }
}

export const SIZE = { width: 120, height: 50 };

export const LINK_STYLE = { color: '#64748b', width: 2, targetMarker: 'arrow' as const };

const PORT_STYLE = { width: 12, height: 12, color: '#ffffff', outline: '#94a3b8', outlineWidth: 2 };

// Drag a link out of the `out` port, and drop it on the `in` port of another
// element. The `in` port only accepts links (`passive`).
const PORT_MAP = {
    in: { cx: 0, cy: 'calc(0.5 * h)', passive: true },
    out: { cx: 'calc(w)', cy: 'calc(0.5 * h)' },
};

export function createElement(id: string, x: number, y: number, label: string): ElementCell {
    return {
        id,
        type: 'element',
        position: { x, y },
        size: SIZE,
        data: { label },
        portStyle: PORT_STYLE,
        portMap: PORT_MAP,
    };
}

// The storage of a new room.
function initialStorage() {
    return {
        cells: new LiveMap<string, Cell>([
            ['a', createElement('a', 40, 60, 'Drag me')],
            ['b', createElement('b', 240, 200, 'Or me')],
            ['a-b', { id: 'a-b', type: 'link', source: { id: 'a', port: 'out' }, target: { id: 'b', port: 'in' }, style: LINK_STYLE }],
        ]),
    };
}

// Embedded in a page, tell it that the room is ready. The JointJS docs load
// the second collaborator only then: two clients joining a new room at the
// same moment would both create its storage.
function StorageLoaded({ roomId }: { roomId: string }) {
    // Suspends until the storage of the room is loaded.
    useStorage((root) => root.cells.size);
    useEffect(() => {
        if (window.parent !== window) {
            window.parent.postMessage({ type: 'liveblocks:storage-loaded', room: roomId }, '*');
        }
    }, [roomId]);
    return null;
}

type CollaborationProps = {
    publicApiKey: string;
    roomId: string;
    name: string;
    color: string;
    children: ReactNode;
};

// Connects the children to a Liveblocks room. They are rendered once the
// storage of the room is loaded.
export function Collaboration({ publicApiKey, roomId, name, color, children }: CollaborationProps) {
    return (
        <LiveblocksProvider publicApiKey={publicApiKey} throttle={16}>
            <RoomProvider
                id={roomId}
                initialPresence={{ name, color, cursor: null }}
                initialStorage={initialStorage}
            >
                <ClientSideSuspense fallback={null}>
                    {children}
                    <StorageLoaded roomId={roomId} />
                </ClientSideSuspense>
            </RoomProvider>
        </LiveblocksProvider>
    );
}
