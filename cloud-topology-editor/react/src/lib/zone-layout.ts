import type { dia } from '@joint/core';

export const ZONE_HEADER_HEIGHT = 40;
export const ZONE_PADDING = 32;
const COLLAPSED_WIDTH = 248;

export function fitZoneToChildren(zone: dia.Element, collapsed: boolean) {
    if (collapsed) {
        zone.resize(COLLAPSED_WIDTH, ZONE_HEADER_HEIGHT);
        return;
    }
    const embeds = zone.getEmbeddedCells({ deep: false }).filter((c) => c.isElement());
    if (embeds.length === 0) {
        const current = zone.size();
        zone.resize(Math.max(current.width, 260), Math.max(current.height, 180));
        return;
    }
    zone.fitToChildren({
        padding: {
            top: ZONE_HEADER_HEIGHT + ZONE_PADDING,
            right: ZONE_PADDING,
            bottom: ZONE_PADDING,
            left: ZONE_PADDING,
        },
    });
}
