import { util } from '@joint/plus';
import Theme from '../theme';
import { SystemJunction } from '../../system/diagram/models';

import type { SystemJunctionAttributes } from '../../system/diagram/models';

/**
 * The junction dot where the wires of a net split.
 * The avoid router moves it to the position libavoid recommends (see `features/avoid-router.ts`).
 */
export default class Junction extends SystemJunction {

    // The type remains the same, the system Junction is overridden with this class.
    static override type = SystemJunction.type;

    defaults(): Partial<SystemJunctionAttributes> {
        return util.defaultsDeep({
            attrs: {
                body: {
                    r: Theme.JunctionRadius,
                    fill: Theme.WireColor,
                }
            }
        }, super.defaults());
    }

    /**
     * Draw the dot for a net of the given width (in bits).
     */
    setBusWidth(width: number) {
        const isBus = width > 1;
        this.attr('body', {
            r: isBus ? Theme.BusJunctionRadius : Theme.JunctionRadius,
            fill: isBus ? Theme.BusColor : Theme.WireColor,
        });
    }
}
