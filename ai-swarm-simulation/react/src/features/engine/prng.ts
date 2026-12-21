/**
 * Seeded pseudo-random source (mulberry32). The built-in engine must be
 * deterministic: the same seed text and question always produce the same
 * cast, the same feed and the same forecast, so screenshots and demos repeat.
 */
export interface Random {
    /** Uniform in [0, 1). */
    readonly next: () => number;
    /** Uniform pick from a non-empty list. */
    readonly pick: <T>(items: readonly T[]) => T;
    /** Normal-ish noise in [-1, 1] (sum of three uniforms). */
    readonly noise: () => number;
}

/** 32-bit FNV-1a hash of a string, for turning text into a seed. */
export function hashSeed(text: string): number {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index++) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 0x01000193);
    }
    return hash >>> 0;
}

/** A small seeded random generator (mulberry32): the same seed always gives the same run. */
export function createRandom(seed: number): Random {
    let state = seed || 1;
    const next = () => {
        state = Math.trunc(state + 0x6d2b79f5);
        let value = Math.imul(state ^ (state >>> 15), 1 | state);
        value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    return {
        next,
        pick: (items) => items[Math.floor(next() * items.length)],
        noise: () => (next() + next() + next()) / 1.5 - 1,
    };
}
