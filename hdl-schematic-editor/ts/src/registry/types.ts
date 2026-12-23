/**
 * @file Definitions of the HDL cell registry.
 * Every Yosys cell type supported by the editor is described by a `CellDefinition`.
 * The definition is the single source of truth for the diagram shape, the ports,
 * the inspector parameters, the stencil and the Yosys JSON conversion.
 */

/**
 * Side of the node the port is placed on.
 */
export type PortSide = 'WEST' | 'EAST' | 'SOUTH';

export type PortDirection = 'in' | 'out';

/**
 * Cell parameters as stored in the diagram data (named as in Yosys), e.g. `{ A_WIDTH: 8, A_SIGNED: 0 }`.
 */
export type CellParameters = Record<string, number | string>;

export interface CellPortDefinition {
    /** Yosys port name, e.g. `A`, `Y`, `CLK` */
    id: string;
    direction: PortDirection;
    /** Defaults to WEST for inputs and EAST for outputs */
    side?: PortSide;
    /** Name displayed next to the pin, inside the symbol */
    name?: string;
    /** Clock inputs are drawn with a clock triangle */
    clock?: boolean;
    /** Name of the parameter defining the active level of the port (bubble when 0) */
    polarity?: string;
    /** Width of the port in bits */
    width: (parameters: CellParameters) => number;
}

export interface CellParameterDefinition {
    label: string;
    /**
     * - `width`: the width of a data port (the cell is made as wide as the wire it's added to)
     * - `count`: another positive integer (e.g. the number of the select bits)
     * - `boolean`: 0 or 1
     * - `polarity`: 1 = active high / rising edge, 0 = active low / falling edge
     * - `bits`: a binary constant (MSB first) as wide as the `WIDTH` parameter
     */
    type: 'width' | 'count' | 'boolean' | 'polarity' | 'bits';
    default: number | string;
    hint?: string;
}

export interface CellDefinition {
    /** Yosys cell type, e.g. `$and` */
    type: string;
    /** Diagram shape type used to render the cell */
    shape: string;
    /** Registry group (stencil section) */
    group: string;
    /** Short name displayed in the inspector */
    name: string;
    description: string;
    /** Key of the symbol drawn by the shape (shape specific) */
    symbol: string;
    ports: CellPortDefinition[];
    parameters: Record<string, CellParameterDefinition>;
}

export interface CellGroupDefinition {
    label: string;
}

export type CellRegistry = Record<string, CellDefinition>;
