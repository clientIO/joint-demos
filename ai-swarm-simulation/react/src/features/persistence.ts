import type { Agent, SwarmCell } from '@/features/model';
import type { SimulationState } from '@/store/simulation-slice';
import { isRecord } from '@/features/is';

/** Versioned so an older shape is ignored instead of restored half-broken. */
const STORAGE_KEY = 'foresight.world.v1';
const FORMAT = 'foresight-world';
const FORMAT_VERSION = 1;
/** Positions change every frame; saving is debounced to this. */
const SAVE_DELAY_MS = 1500;
/** A world file larger than this is not a world this app wrote. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** A world as saved in this browser or in a `.foresight.json` file. */
export interface SavedWorld {
    readonly format: typeof FORMAT;
    readonly version: typeof FORMAT_VERSION;
    readonly savedAt: number;
    readonly simulation: SimulationState;
    readonly cells: readonly SwarmCell[];
}


function isCell(value: unknown): value is SwarmCell {
    if (!isRecord(value)) return false;
    const { id, type, data } = value;
    return (typeof id === 'string' || typeof id === 'number') && (type === 'element' || type === 'link') && isRecord(data);
}

const ARRAY_FIELDS = ['agents', 'posts', 'rounds', 'forecasts', 'surveys', 'entityKinds'] as const;

function isSimulation(value: unknown): value is SimulationState {
    if (!isRecord(value)) return false;
    if (typeof value.seed !== 'string' || typeof value.question !== 'string') return false;
    if (typeof value.currentRound !== 'number' || typeof value.totalRounds !== 'number') return false;
    return ARRAY_FIELDS.every((field) => Array.isArray(value[field]));
}

/** Worlds saved before agents carried `influence` kept it inside the role text ("Mayor · influence:95"). */
const LEGACY_INFLUENCE = /\s*·\s*influence:(\d+)\s*$/;
const DEFAULT_INFLUENCE = 0.5;

/** An agent from a saved world, with `influence` as a field (read from the legacy role text if needed). */
function withInfluence(agent: Agent): Agent {
    if (typeof agent.influence === 'number') return agent;
    const legacy = LEGACY_INFLUENCE.exec(agent.role);
    return { ...agent, role: agent.role.replace(LEGACY_INFLUENCE, ''), influence: legacy ? Number(legacy[1]) / 100 : DEFAULT_INFLUENCE };
}

/** Checks untrusted JSON (a file, or storage another version wrote) before anything reaches the store. */
export function parseSavedWorld(value: unknown): SavedWorld | null {
    if (!isRecord(value) || value.format !== FORMAT || value.version !== FORMAT_VERSION) return null;
    const { savedAt, simulation, cells } = value;
    if (typeof savedAt !== 'number' || !isSimulation(simulation) || !Array.isArray(cells) || cells.length === 0) return null;
    if (!cells.every(isCell)) return null;
    return { format: FORMAT, version: FORMAT_VERSION, savedAt, simulation: { ...simulation, agents: simulation.agents.map(withInfluence) }, cells };
}

/** Builds the saved form of the current world. */
export function toSavedWorld(simulation: SimulationState, cells: readonly SwarmCell[]): SavedWorld {
    return { format: FORMAT, version: FORMAT_VERSION, savedAt: Date.now(), simulation, cells };
}

/** The last world saved in this browser, if any. */
export function loadSavedWorld(): SavedWorld | null {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? parseSavedWorld(JSON.parse(raw)) : null;
    } catch {
        return null;
    }
}

let timer: ReturnType<typeof setTimeout> | undefined;

/** Saves a finished or stopped world, debounced; a private window or full storage fails silently. */
export function scheduleSave(simulation: SimulationState, cells: readonly SwarmCell[]): void {
    clearTimeout(timer);
    timer = setTimeout(() => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(toSavedWorld(simulation, cells)));
        } catch {
            // Nothing to do: the world simply is not remembered on this browser.
        }
    }, SAVE_DELAY_MS);
}

/** Reads a world file the user picked; rejects anything this app did not write. */
export async function readWorldFile(file: File): Promise<SavedWorld> {
    if (file.size > MAX_FILE_BYTES) throw new Error('That file is too large to be a Foresight world.');
    let parsed: unknown;
    try {
        parsed = JSON.parse(await file.text());
    } catch {
        throw new Error('That file is not valid JSON.');
    }
    const world = parseSavedWorld(parsed);
    if (!world) throw new Error('That file is not a Foresight world (or it was saved by a newer version).');
    return world;
}
