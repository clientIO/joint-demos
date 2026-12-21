import { describe, expect, it } from 'vitest';
import { INPUT_LIMITS } from '@/features/llm/models';
import type { Agent } from '@/features/model';
import { mapPrompt, roundPrompt } from './llm-prompts';

const AGENT: Agent = { id: 'agent-a', entityId: 'a', name: 'Ada', role: 'Mayor', influence: 0.9, voice: 'calm', goals: ['win'], stance: 0.4 };

describe('prompts', () => {
    it('cut a story to its input limit', () => {
        const prompt = mapPrompt('x'.repeat(INPUT_LIMITS.seed + 500), 'q', { minEntities: 12, maxEntities: 32, minRelations: 12 });
        expect(prompt).toContain('x'.repeat(INPUT_LIMITS.seed));
        expect(prompt).not.toContain('x'.repeat(INPUT_LIMITS.seed + 1));
    });

    it('tell a batch it writes for one group only when the round is split', () => {
        const base = { question: 'q', round: 1, totalRounds: 2, batch: [AGENT], agents: [AGENT], feed: [], injectedEvents: [], maxNewRelations: 2 };
        expect(roundPrompt({ ...base, isOneOfSeveral: true })).toContain('you write for this group');
        expect(roundPrompt({ ...base, isOneOfSeveral: false })).not.toContain('you write for this group');
        expect(roundPrompt({ ...base, isOneOfSeveral: false })).toContain('(empty — this is the opening round)');
    });

    it('show injected events as breaking news', () => {
        const prompt = roundPrompt({ question: 'q', round: 2, totalRounds: 2, batch: [AGENT], agents: [AGENT], feed: [], injectedEvents: ['Strike called off'], isOneOfSeveral: false, maxNewRelations: 4 });
        expect(prompt).toContain('Breaking events everyone just saw:\n- Strike called off');
    });
});
