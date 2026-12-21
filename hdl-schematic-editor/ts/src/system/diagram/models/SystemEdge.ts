import { dia } from '@joint/plus';
import { Attribute } from '../const';

import type { SystemModel } from '../types';

const TYPE = 'Edge';

/**
 * Edge model attributes interface.
 */
export interface SystemEdgeAttributes extends dia.Link.Attributes {
    [Attribute.SourceIndex]: number;
    [Attribute.NetSource]?: dia.Link.EndJSON;
}

/**
 * Abstract base class for system edges in the diagram.
 */
export default abstract class SystemEdge<
    A extends SystemEdgeAttributes = SystemEdgeAttributes,
> extends dia.Link implements SystemModel {

    static type = TYPE;

    defaults(): Partial<A> {
        return {
            ...super.defaults,
            type: TYPE,
        } as Partial<A> & { type: string }; // Ensure type is included
    }

    /**
     * Get the data path for this link in the diagram data structure.
     */
    getDataPath(): string {
        const { id: sourceId } = this.getNetSource();
        const sourceIndex = this.get(Attribute.SourceIndex);
        if (sourceId == null || sourceIndex == null) {
            throw new Error('Cannot get data path for link with undefined source ID or source index');
        }
        return `${sourceId}/to/${sourceIndex}`;
    }

    /**
     * Get the node port the edge comes from in the diagram data.
     * It's the link source, unless the edge starts at a junction.
     */
    getNetSource(): dia.Link.EndJSON {
        return this.get(Attribute.NetSource) || this.source();
    }

    /**
     * Type guard to check if the cell is a SystemEdge.
     */
    static isEdge(cell: dia.Cell): cell is SystemEdge {
        return cell.get('type') === TYPE;
    }
}

