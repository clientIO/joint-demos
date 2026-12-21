import { util } from '@joint/plus';
import Edge from './Edge';
import { Attribute } from '../const';
import { SystemTrunk } from '../../system/diagram/models';

import type { EdgeAttributes } from './Edge';

/**
 * The wire from an output port driving several wires to the junction where they split.
 * It's not a wire of the diagram data: it can't be selected or removed on its own
 * (clicking it selects the wires of the net).
 */
export default class Trunk extends Edge {

    // The type remains the same, the system Trunk is overridden with this class.
    static override type = SystemTrunk.type;

    defaults(): Partial<EdgeAttributes> {
        return util.defaultsDeep({
            type: SystemTrunk.type,
            [Attribute.Removable]: false,
            [Attribute.Selectable]: false,
        }, super.defaults());
    }
}
