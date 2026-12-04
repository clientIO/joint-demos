import { useEffect } from 'react';
import { usePaper } from '@joint/react';
// Not the suspense hooks: `useOthers` from `@liveblocks/react/suspense` waits for
// the connection, and the diagram must not suspend again once it is shown.
import { useOthers, useUpdateMyPresence } from '@liveblocks/react';

// Shares your cursor, and draws the cursors of the others. The cursor is sent
// in graph coordinates, so it lands right at any zoom and scroll.
export function Cursors() {
    const { paper } = usePaper();
    const updateMyPresence = useUpdateMyPresence();
    const others = useOthers();

    useEffect(() => {
        if (!paper) return;
        const onMove = (evt: PointerEvent) => {
            updateMyPresence({ cursor: paper.clientToLocalPoint(evt.clientX, evt.clientY).toJSON() });
        };
        const onLeave = () => updateMyPresence({ cursor: null });
        paper.el.addEventListener('pointermove', onMove);
        paper.el.addEventListener('pointerleave', onLeave);
        return () => {
            paper.el.removeEventListener('pointermove', onMove);
            paper.el.removeEventListener('pointerleave', onLeave);
        };
    }, [paper, updateMyPresence]);

    if (!paper) return null;
    return others.map(({ connectionId, presence }) => {
        if (!presence.cursor) return null;
        const { x, y } = paper.localToPaperPoint(presence.cursor);
        return (
            <div
                key={connectionId}
                className="cursor"
                style={{ transform: `translate(${x}px, ${y}px)`, background: presence.color }}
            >
                {presence.name}
            </div>
        );
    });
}
