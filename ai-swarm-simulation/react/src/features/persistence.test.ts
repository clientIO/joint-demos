import { describe, expect, it } from 'vitest';
import { parseSavedWorld } from './persistence';

/** The smallest world file the parser accepts, with one agent in the given shape. */
function worldWith(agent: Record<string, unknown>) {
    return {
        format: 'foresight-world',
        version: 1,
        savedAt: 1,
        simulation: { seed: 's', question: 'q', currentRound: 1, totalRounds: 2, agents: [agent], posts: [], rounds: [], forecasts: [], surveys: [], entityKinds: [] },
        cells: [{ id: 'a', type: 'element', position: { x: 0, y: 0 }, size: { width: 40, height: 40 }, data: { name: 'A', kind: 'person', summary: '', influence: 0.5, stance: 0 }}],
    };
}

describe('parseSavedWorld', () => {
    it('moves influence out of the role text of worlds saved before it was a field', () => {
        const saved = parseSavedWorld(worldWith({ id: 'agent-a', entityId: 'a', name: 'A', role: 'Mayor · influence:95', voice: 'v', goals: [], stance: 0.2 }));
        expect(saved?.simulation.agents[0]).toMatchObject({ role: 'Mayor', influence: 0.95 });
    });

    it('keeps a current agent as it is', () => {
        const saved = parseSavedWorld(worldWith({ id: 'agent-a', entityId: 'a', name: 'A', role: 'Mayor', influence: 0.4, voice: 'v', goals: [], stance: 0.2 }));
        expect(saved?.simulation.agents[0]).toMatchObject({ role: 'Mayor', influence: 0.4 });
    });

    it('rejects anything this app did not write', () => {
        expect(parseSavedWorld({ format: 'other' })).toBeNull();
        expect(parseSavedWorld([1, 2])).toBeNull();
    });
});
