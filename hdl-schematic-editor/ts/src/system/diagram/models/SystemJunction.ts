import { util } from '@joint/plus';
import SystemNode from './SystemNode';

import type { dia } from '@joint/plus';
import type { Attribute } from '../const';
import type { SystemNodeAttributes } from './SystemNode';

const TYPE = 'Junction';

export interface SystemJunctionAttributes extends SystemNodeAttributes {
    [Attribute.NetSource]?: dia.Link.EndJSON;
}

/**
 * The point where the edges of a port with several edges split.
 * It is not part of the diagram data: the builder adds a junction for every such port,
 * connected to the port by a trunk (see `SystemTrunk`), and the edges start at the junction.
 * Its position is the junction point (the element has no size).
 */
export default class SystemJunction<
    A extends SystemJunctionAttributes = SystemJunctionAttributes
> extends SystemNode<A> {

    static type = TYPE;

    preinitialize(): void {
        this.markup = util.svg/* xml */`
            <circle @selector="body" pointer-events="none"/>
        `;
    }

    defaults(): Partial<A> {
        return {
            ...super.defaults(),
            type: TYPE,
            size: { width: 0, height: 0 },
            attrs: {
                root: {
                    pointerEvents: 'none',
                },
                body: {
                    r: 3,
                }
            }
        } as Partial<A>;
    }

    /**
     * Type guard to check if the cell is a SystemJunction.
     */
    static isJunction(cell: dia.Cell): cell is SystemJunction {
        return cell.get('type') === TYPE;
    }
}
