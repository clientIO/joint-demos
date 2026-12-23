import { dia } from '@joint/plus';

const TYPE = 'Obstacle';

/**
 * An invisible area the wires are routed around: the label of a node, drawn outside of the node.
 * It is not part of the diagram data: the builder adds it to the node (embedded, so it moves with the node).
 */
export default class SystemObstacle extends dia.Element {

    static type = TYPE;

    preinitialize(): void {
        this.markup = [];
    }

    defaults(): Partial<dia.Element.Attributes> {
        return { ...super.defaults, type: TYPE, z: -1 };
    }

    static isObstacle(cell: dia.Cell): cell is SystemObstacle {
        return cell.get('type') === TYPE;
    }
}
