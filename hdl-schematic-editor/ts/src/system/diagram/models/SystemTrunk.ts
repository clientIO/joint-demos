import SystemEdge from './SystemEdge';

import type { SystemEdgeAttributes } from './SystemEdge';

const TYPE = 'Trunk';

/**
 * The link from a port with several edges to its junction (see `SystemJunction`).
 * It is not part of the diagram data.
 */
export default class SystemTrunk<
    A extends SystemEdgeAttributes = SystemEdgeAttributes,
> extends SystemEdge<A> {

    static type = TYPE;

    defaults(): Partial<A> {
        return {
            ...super.defaults(),
            type: TYPE,
        } as Partial<A>;
    }
}
