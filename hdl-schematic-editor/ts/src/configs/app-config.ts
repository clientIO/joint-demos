/**
 * Zooming settings for the diagram paper.
 */
export const Zoom = {
    Min: 0.2,
    Max: 3,
    Step: 10
} as const;

/**
 * Default module name.
 */
export const defaultModuleName = 'top';

/**
 * The example netlists (`assets/examples`, made with `yosys -p "prep -top <module>; write_json <file>"`).
 * The first one is loaded on start.
 */
export const examples = [
    { name: 'Counter with a limit', file: 'counter.json' },
    { name: 'ALU with a zero flag', file: 'alu.json' },
    { name: 'Traffic light controller', file: 'traffic.json' },
    { name: 'LFSR (pseudo-random generator)', file: 'lfsr.json' },
    { name: 'PWM generator', file: 'pwm.json' },
    { name: 'Parity checker', file: 'parity.json' },
];
