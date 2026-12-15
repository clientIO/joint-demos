import { linkTools } from '@joint/plus';
import type { dia } from '@joint/plus';
import { isDuplicateEvent } from './stencil-drag';

/*
 * The handles of the selected connection (JointJS link tools, their colors in `canvas.css`): dots at its ends, dragged
 * to connect them elsewhere (or along the side of the same shape, see `connectionStrategy`), and smaller ones at its
 * bends.
 */

const SourceDot = linkTools.SourceArrowhead.extend({
    tagName: 'circle',
    attributes: { class: 'scada-connection-end', r: 10 },
});

const TargetDot = linkTools.TargetArrowhead.extend({
    tagName: 'circle',
    attributes: { class: 'scada-connection-end', r: 10 },
});

const BendDot = linkTools.Vertices.VertexHandle.extend({
    attributes: { class: 'scada-connection-bend', r: 7 },
});

/** The bends: a press on the line adds one - not with Cmd / Ctrl, that drags a copy (see `EditInteractions`). */
class Bends extends linkTools.Vertices {
    protected guard(event: dia.Event): boolean {
        return isDuplicateEvent(event) || super.guard(event);
    }
}

/** The handles of a connection whose line is drawn by the part (`selector`) of its markup. */
export function connectionTools(selector: string): dia.ToolView[] {
    return [
        // On the line itself: no path of the tool over it.
        new Bends({ handleClass: BendDot, vertexAdding: { interactiveLinkNode: selector } }),
        new SourceDot(),
        new TargetDot(),
    ];
}
