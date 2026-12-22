import { linkTools } from '@joint/plus';
import type { dia } from '@joint/plus';
import { isDuplicateEvent } from './stencil-drag';

/*
 * The handles of the selected connection (JointJS link tools, their colors in `canvas.css`): dots at its ends, dragged
 * to connect them elsewhere (or along the side of the same shape, see `connectionStrategy`), and smaller ones at its
 * bends. The view reads its `tagName` and `attributes` while it is constructed: they are set in `preinitialize()`.
 */

class SourceDot extends linkTools.SourceArrowhead {
    preinitialize() {
        this.tagName = 'circle';
        this.attributes = { class: 'scada-connection-end', r: 10 };
    }
}

class TargetDot extends linkTools.TargetArrowhead {
    preinitialize() {
        this.tagName = 'circle';
        this.attributes = { class: 'scada-connection-end', r: 10 };
    }
}

class BendDot extends linkTools.Vertices.VertexHandle {
    preinitialize() {
        this.attributes = { class: 'scada-connection-bend', r: 7 };
    }
}

/**
 * The bends: a press on the line adds one - not with Cmd / Ctrl, that drags a copy (see `EditInteractions`).
 * WORKAROUND (@joint/core 4.3.5, https://github.com/clientIO/joint/issues/3540): no way to decide which presses add a
 * vertex. Replace the subclass with the `vertexAdding.validate` option once released. Note that `guard()` also skips
 * the presses on the bends themselves (with Cmd / Ctrl), `validate` only the adding of a vertex.
 */
class Bends extends linkTools.Vertices {
    protected guard(event: dia.Event): boolean {
        return isDuplicateEvent(event) || super.guard(event);
    }
}

/** The handles of a connection whose line is drawn by the part (`selector`) of its markup. */
export function connectionTools(selector: string): dia.ToolView[] {
    return [
        // On the line itself: no path of the tool over it.
        new Bends({ handleClass: BendDot, vertexAdding: { interactiveLinkNode: selector }}),
        new SourceDot(),
        new TargetDot(),
    ];
}
