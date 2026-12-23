import { util } from '@joint/plus';
import HdlCell from './HdlCell';
import { NodeTypes } from '../const';
import { symbolBodyAttributes, symbolTextAttributes } from '../theme';

import type { HdlPort } from './HdlNode';
import type { HdlCellAttributes } from './HdlCell';

const markup = util.svg/* xml*/`
    <rect @selector="background"/>
    <circle @selector="body" class="node-body"/>
    <text @selector="symbol"/>
    <text @selector="label"/>
`;

const SIZE = 40;
const RADIUS = 13;

/**
 * An operator (e.g. arithmetic, comparison, reduction), drawn as a circle with the operator symbol.
 */
export default class Operator extends HdlCell {

    static type = NodeTypes.Operator;

    preinitialize(): void {
        this.markup = markup;
    }

    defaults(): Partial<HdlCellAttributes> {
        return util.defaultsDeep({
            type: NodeTypes.Operator,
            size: { width: SIZE, height: SIZE },
            attrs: {
                body: {
                    ...symbolBodyAttributes,
                    cx: SIZE / 2,
                    cy: SIZE / 2,
                    r: RADIUS,
                },
                symbol: {
                    ...symbolTextAttributes,
                    x: SIZE / 2,
                    y: SIZE / 2,
                    fontSize: 15,
                    fontWeight: 'bold',
                }
            }
        }, super.defaults());
    }

    protected updateSymbol() {
        this.attr(['symbol', 'text'], this.getDefinition()?.symbol || '?');
    }

    getPortDefinitions(): HdlPort[] {
        const inputs = this.getSidePorts('WEST');
        const outputs = this.getSidePorts('EAST');
        // A single input in the middle, two inputs at y = 10 and y = 30. The pins reach the circle.
        const inputYs = inputs.length === 1 ? [SIZE / 2] : [10, 30];
        const pinLength = (y: number) => Math.round(SIZE / 2 - Math.sqrt(RADIUS * RADIUS - (y - SIZE / 2) ** 2));
        return [
            ...inputs.map((port, index) => this.createPort(port, 0, inputYs[index], { length: pinLength(inputYs[index]) })),
            ...outputs.map(port => this.createPort(port, SIZE, SIZE / 2, { length: SIZE / 2 - RADIUS })),
        ];
    }
}
