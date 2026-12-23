/**
 * @file The registry of supported Yosys cells.
 *
 * To support another Yosys cell type, add a definition here (and a symbol to the shape, if needed).
 * Cells without a definition are still imported - they are displayed as generic blocks
 * and exported back unchanged.
 */
import type { YosysValue } from '../yosys/types';
import type { CellDefinition, CellGroupDefinition, CellParameters, CellParameterDefinition, CellPortDefinition, CellRegistry } from './types';

export * from './types';

/**
 * Groups of the cells (the stencil and the cell picker sections).
 */
export const cellGroups: Record<string, CellGroupDefinition> = {
    logic: { label: 'Logic gates' },
    operators: { label: 'Logic operators' },
    arithmetic: { label: 'Arithmetic' },
    comparison: { label: 'Comparison' },
    selection: { label: 'Selection' },
    sequential: { label: 'Registers' },
};

// Shape types (see diagram/models)
const GATE = 'hdl.Gate';
const OPERATOR = 'hdl.Operator';
const MUX = 'hdl.Mux';
const REGISTER = 'hdl.Register';

// Parameters

// The parameters are named as in Yosys
const WIDTH: CellParameterDefinition = { label: 'Width', type: 'width', default: 1, hint: 'The number of bits of the data ports.' };
const S_WIDTH: CellParameterDefinition = { label: 'Cases', type: 'count', default: 2, hint: 'The number of the one-hot select bits.' };
const signed = (id: string): CellParameterDefinition => ({ label: `${id} signed`, type: 'boolean', default: 0 });
const portWidth = (id: string, type: 'width' | 'count' = 'width'): CellParameterDefinition => ({ label: `${id} width`, type, default: 1 });
const polarity = (label: string): CellParameterDefinition => ({ label, type: 'polarity', default: 1 });
const value = (label: string): CellParameterDefinition => ({ label, type: 'bits', default: '0', hint: 'Binary value (MSB first).' });

// Ports

const one = () => 1;
const param = (name: string) => (parameters: CellParameters) => toInt(parameters[name], 1);
const width = param('WIDTH');
const port = (id: string, direction: 'in' | 'out', extra: Partial<CellPortDefinition> = {}): CellPortDefinition => ({ id, direction, width, ...extra });
// The ports of the operators are as wide as their parameters (e.g. `A_WIDTH`)
const A = port('A', 'in', { width: param('A_WIDTH') });
const B = port('B', 'in', { width: param('B_WIDTH') });
const Y = port('Y', 'out', { width: param('Y_WIDTH') });
const D = port('D', 'in', { name: 'D' });
const Q = port('Q', 'out', { name: 'Q' });
const CLK = port('CLK', 'in', { clock: true, polarity: 'CLK_POLARITY', width: one });
const EN = port('EN', 'in', { name: 'EN', polarity: 'EN_POLARITY', width: one });
const reset = (id: string) => port(id, 'in', { name: 'R', side: 'SOUTH', polarity: `${id}_POLARITY`, width: one });

// Definitions

/**
 * A Yosys operator cell: its parameters are the widths and the signedness of its ports.
 * A 1-bit result (e.g. of a comparison) keeps its width when the cell is made wider.
 */
function operator(type: string, shape: string, group: string, symbol: string, name: string, description: string, binary = true, bitResult = false): CellDefinition {
    const parameters: Record<string, CellParameterDefinition> = { A_SIGNED: signed('A'), A_WIDTH: portWidth('A') };
    if (binary) Object.assign(parameters, { B_SIGNED: signed('B'), B_WIDTH: portWidth('B') });
    parameters.Y_WIDTH = portWidth('Y', bitResult ? 'count' : 'width');
    return { type, shape, group, symbol, name, description, ports: binary ? [A, B, Y] : [A, Y], parameters };
}

function register(type: string, name: string, description: string, ports: CellPortDefinition[], parameters: Record<string, CellParameterDefinition>): CellDefinition {
    return { type, shape: REGISTER, group: 'sequential', symbol: 'dff', name, description, ports, parameters: { WIDTH, ...parameters }};
}

const gate = (type: string, symbol: string, name: string, description: string, binary = true) => operator(type, GATE, 'logic', symbol, name, description, binary);
const logic = (type: string, symbol: string, name: string, description: string, binary = true) => operator(type, OPERATOR, 'operators', symbol, name, description, binary, true);
const arithmetic = (type: string, symbol: string, name: string, description: string, binary = true) => operator(type, OPERATOR, 'arithmetic', symbol, name, description, binary);
const comparison = (type: string, symbol: string, name: string, description: string) => operator(type, OPERATOR, 'comparison', symbol, name, description, true, true);
const singleBitGate = (type: string, symbol: string, name: string, description: string): CellDefinition => ({
    type, shape: GATE, group: 'logic', symbol, name, description, parameters: {},
    ports: [A, B, Y].map(p => ({ ...p, width: one })),
});

const definitions: CellDefinition[] = [
    gate('$not', 'not', 'NOT', 'Bitwise inverter: Y = ~A', false),
    gate('$and', 'and', 'AND', 'Bitwise AND: Y = A & B'),
    gate('$or', 'or', 'OR', 'Bitwise OR: Y = A | B'),
    gate('$xor', 'xor', 'XOR', 'Bitwise exclusive OR: Y = A ^ B'),
    gate('$xnor', 'xnor', 'XNOR', 'Bitwise exclusive NOR: Y = A ~^ B'),
    singleBitGate('$_NAND_', 'nand', 'NAND', 'Single-bit NAND gate: Y = ~(A & B)'),
    singleBitGate('$_NOR_', 'nor', 'NOR', 'Single-bit NOR gate: Y = ~(A | B)'),
    logic('$logic_not', '!', 'Logical NOT', 'Y = !A (1 if all the bits of A are 0)', false),
    logic('$logic_and', '&&', 'Logical AND', 'Y = A && B'),
    logic('$logic_or', '||', 'Logical OR', 'Y = A || B'),
    logic('$reduce_and', '&', 'Reduce AND', 'Y = &A (1 if all the bits of A are 1)', false),
    logic('$reduce_or', '|', 'Reduce OR', 'Y = |A (1 if any bit of A is 1)', false),
    logic('$reduce_xor', '^', 'Reduce XOR', 'Y = ^A (the parity of A)', false),
    arithmetic('$add', '+', 'Adder', 'Addition: Y = A + B'),
    arithmetic('$sub', '−', 'Subtractor', 'Subtraction: Y = A - B'),
    arithmetic('$mul', '×', 'Multiplier', 'Multiplication: Y = A * B'),
    arithmetic('$div', '÷', 'Divider', 'Division: Y = A / B'),
    arithmetic('$mod', '%', 'Modulo', 'Remainder: Y = A % B'),
    arithmetic('$neg', '−', 'Negation', 'Two\'s complement: Y = -A', false),
    arithmetic('$shl', '<<', 'Shift left', 'Logical shift: Y = A << B'),
    arithmetic('$shr', '>>', 'Shift right', 'Logical shift: Y = A >> B'),
    comparison('$eq', '=', 'Equal', 'Equality: Y = (A == B)'),
    comparison('$ne', '≠', 'Not equal', 'Inequality: Y = (A != B)'),
    comparison('$lt', '<', 'Less than', 'Comparison: Y = (A < B)'),
    comparison('$le', '≤', 'Less or equal', 'Comparison: Y = (A <= B)'),
    comparison('$gt', '>', 'Greater than', 'Comparison: Y = (A > B)'),
    comparison('$ge', '≥', 'Greater or equal', 'Comparison: Y = (A >= B)'),
    {
        type: '$mux', shape: MUX, group: 'selection', symbol: 'mux', name: 'Multiplexer',
        description: '2-to-1 multiplexer: Y = S ? B : A',
        ports: [port('A', 'in', { name: '0' }), port('B', 'in', { name: '1' }), port('S', 'in', { side: 'SOUTH', width: one }), port('Y', 'out')],
        parameters: { WIDTH },
    },
    {
        type: '$pmux', shape: MUX, group: 'selection', symbol: 'mux', name: 'Parallel multiplexer',
        description: 'Y = A if S is 0, otherwise the slice of B selected by the one-hot S',
        ports: [
            port('A', 'in', { name: 'A' }),
            port('B', 'in', { name: 'B', width: p => width(p) * toInt(p.S_WIDTH, 2) }),
            port('S', 'in', { side: 'SOUTH', width: p => toInt(p.S_WIDTH, 2) }),
            port('Y', 'out')
        ],
        parameters: { WIDTH, S_WIDTH },
    },
    register('$dff', 'D flip-flop', 'Edge-triggered register: Q <= D', [D, CLK, Q], { CLK_POLARITY: polarity('Clock edge') }),
    register('$dffe', 'D flip-flop with enable', 'Edge-triggered register: Q <= EN ? D : Q', [D, EN, CLK, Q], {
        CLK_POLARITY: polarity('Clock edge'), EN_POLARITY: polarity('Enable level')
    }),
    register('$adff', 'D flip-flop with reset', 'Asynchronous reset: Q <= ARST ? ARST_VALUE : D', [D, CLK, reset('ARST'), Q], {
        CLK_POLARITY: polarity('Clock edge'), ARST_POLARITY: polarity('Reset level'), ARST_VALUE: value('Reset value')
    }),
    register('$adffe', 'D flip-flop with reset and enable', 'Asynchronous reset: Q <= ARST ? ARST_VALUE : EN ? D : Q', [D, EN, CLK, reset('ARST'), Q], {
        CLK_POLARITY: polarity('Clock edge'), EN_POLARITY: polarity('Enable level'), ARST_POLARITY: polarity('Reset level'), ARST_VALUE: value('Reset value')
    }),
    register('$sdff', 'D flip-flop with synchronous reset', 'On the clock edge: Q <= SRST ? SRST_VALUE : D', [D, CLK, reset('SRST'), Q], {
        CLK_POLARITY: polarity('Clock edge'), SRST_POLARITY: polarity('Reset level'), SRST_VALUE: value('Reset value')
    }),
    register('$dlatch', 'D latch', 'Level-sensitive latch: Q follows D while EN is active', [D, EN, Q], { EN_POLARITY: polarity('Enable level') }),
];

export const cellRegistry: CellRegistry = Object.fromEntries(definitions.map(definition => [definition.type, definition]));

/**
 * Resolve the cell definition for the given Yosys cell type.
 */
export function resolveCellDefinition(cellType: string | null | undefined): CellDefinition | null {
    return (cellType && cellRegistry[cellType]) || null;
}

/**
 * Get the default parameters of the given cell definition (as wide as `bitWidth`, if given).
 */
export function getDefaultParameters(definition: CellDefinition, bitWidth?: number): CellParameters {
    const parameters: CellParameters = {};
    Object.entries(definition.parameters).forEach(([key, { type, default: defaultValue }]) => {
        parameters[key] = defaultValue;
        if (bitWidth && type === 'width') parameters[key] = bitWidth;
        if (bitWidth && type === 'bits') parameters[key] = '0'.repeat(bitWidth);
    });
    return parameters;
}

/**
 * Get the width of the cell (its widest data port), e.g. to keep it when the cell type changes.
 */
export function getCellWidth(definition: CellDefinition, parameters: CellParameters): number {
    const widths = Object.entries(definition.parameters).filter(([, { type }]) => type === 'width').map(([key]) => toInt(parameters[key], 1));
    return Math.max(1, ...widths);
}

/**
 * Convert the parameters of a cell to the Yosys cell parameters.
 */
export function toYosysParameters(definition: CellDefinition, parameters: CellParameters): Record<string, YosysValue> {
    const yosys: Record<string, YosysValue> = {};
    Object.entries(definition.parameters).forEach(([key, { type, default: defaultValue }]) => {
        yosys[key] = type === 'bits' ? toBinary(parameters[key], width(parameters)) : toInt(parameters[key], defaultValue as number);
    });
    return yosys;
}

/**
 * Convert the Yosys cell parameters to the parameters of a cell.
 */
export function fromYosysParameters(definition: CellDefinition, yosys: Record<string, YosysValue> = {}): CellParameters {
    const parameters: CellParameters = {};
    Object.entries(definition.parameters).forEach(([key, { type, default: defaultValue }]) => {
        parameters[key] = type === 'bits' ? toBinary(yosys[key], toInt(yosys.WIDTH, 1)) : toInt(yosys[key], defaultValue as number);
    });
    return parameters;
}

/**
 * Parse a Yosys parameter value. Integers are written as binary strings
 * by Yosys, unless the `-compat-int` option is used.
 */
export function toInt(value: YosysValue | undefined, defaultValue = 0): number {
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && /^[01]+$/.test(value)) return parseInt(value, 2);
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) return parseInt(value, 10);
    return defaultValue;
}

/**
 * Get a binary string (MSB first) of the given width.
 */
function toBinary(value: YosysValue | undefined, bitWidth: number): string {
    const bits = typeof value === 'number' ? value.toString(2) : (typeof value === 'string' && /^[01xz]+$/.test(value) ? value : '0');
    return bits.length > bitWidth ? bits.slice(bits.length - bitWidth) : bits.padStart(bitWidth, '0');
}
