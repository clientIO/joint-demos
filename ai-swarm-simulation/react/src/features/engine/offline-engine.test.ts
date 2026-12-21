import { describe, expect, it } from 'vitest';
import type { Agent, Post } from '@/features/model';
import { offlineEngine } from './offline-engine';
import { SCENARIOS } from './scenarios';
import { type RoundContext, type WorldGraph } from './types';
import { canSpeakKind } from '@/features/model';

const SCENARIO = SCENARIOS[0];
const signal = new AbortController().signal;

async function runRounds(graph: WorldGraph, agents: readonly Agent[], count: number) {
    let posts: readonly Post[] = [];
    let live = agents;
    const summaries = [];
    for (let round = 1; round <= count; round++) {
        const context: RoundContext = { round, totalRounds: count, question: SCENARIO.question, seed: SCENARIO.seed, graph, agents: live, posts, injectedEvents: [], signal };
        const result = await offlineEngine.runRound(context);
        posts = [...posts, ...result.posts];
        live = live.map((agent) => ({ ...agent, stance: result.stances[agent.id] ?? agent.stance }));
        summaries.push(result.summary);
    }
    return { posts, agents: live, summaries };
}

describe('offline engine', () => {
    it('maps a scenario into a connected world', async() => {
        const graph = await offlineEngine.extractGraph(SCENARIO.seed, SCENARIO.question, signal);
        const ids = new Set(graph.entities.map((entity) => entity.id));
        expect(graph.entities.length).toBeGreaterThan(5);
        expect(ids.size).toBe(graph.entities.length);
        for (const relation of graph.relations) {
            expect(ids.has(relation.source) && ids.has(relation.target)).toBe(true);
        }
    });

    it('casts only people and organisations', async() => {
        const graph = await offlineEngine.extractGraph(SCENARIO.seed, SCENARIO.question, signal);
        const agents = await offlineEngine.castAgents(graph, SCENARIO.seed, SCENARIO.question, signal);
        expect(agents.length).toBe(graph.entities.filter((entity) => canSpeakKind(entity.kind)).length);
        for (const agent of agents) expect(agent.stance).toBeGreaterThanOrEqual(-1);
    });

    it('is deterministic: the same story and question give the same run', async() => {
        const once = async() => {
            const graph = await offlineEngine.extractGraph(SCENARIO.seed, SCENARIO.question, signal);
            const agents = await offlineEngine.castAgents(graph, SCENARIO.seed, SCENARIO.question, signal);
            const { posts, agents: finalAgents } = await runRounds(graph, agents, 3);
            return { texts: posts.map((post) => post.text), stances: finalAgents.map((agent) => agent.stance) };
        };
        expect(await once()).toEqual(await once());
    });

    it('keeps stances in range, posts authored by agents, and writes a verdict', async() => {
        const graph = await offlineEngine.extractGraph(SCENARIO.seed, SCENARIO.question, signal);
        const agents = await offlineEngine.castAgents(graph, SCENARIO.seed, SCENARIO.question, signal);
        const { posts, agents: finalAgents, summaries } = await runRounds(graph, agents, 4);
        const agentIds = new Set(agents.map((agent) => agent.id));

        expect(posts.length).toBeGreaterThan(0);
        for (const post of posts) expect(agentIds.has(post.agentId)).toBe(true);
        for (const agent of finalAgents) {
            expect(agent.stance).toBeGreaterThanOrEqual(-1);
            expect(agent.stance).toBeLessThanOrEqual(1);
        }
        const context: RoundContext = { round: 4, totalRounds: 4, question: SCENARIO.question, seed: SCENARIO.seed, graph, agents: finalAgents, posts, injectedEvents: [], signal };
        const report = await offlineEngine.writeReport(context, summaries);
        expect(report.verdict).toMatch(/^(Likely|Leans) (yes|no)$|^Too close to call$/);
        expect(report.confidence).toBeGreaterThan(0);
        expect(report.confidence).toBeLessThan(1);
    });

    it('counts only its own rounds in a later forecast', async() => {
        const graph = await offlineEngine.extractGraph(SCENARIO.seed, SCENARIO.question, signal);
        const agents = await offlineEngine.castAgents(graph, SCENARIO.seed, SCENARIO.question, signal);
        const { posts, agents: finalAgents } = await runRounds(graph, agents, 3);
        const lateRounds = [{ index: 3, headline: 'Late', mood: 0.1 }];
        const context: RoundContext = { round: 3, totalRounds: 3, question: SCENARIO.question, seed: SCENARIO.seed, graph, agents: finalAgents, posts, injectedEvents: [], signal };
        const report = await offlineEngine.writeReport(context, lateRounds);
        const ownPosts = posts.filter((post) => post.round >= 3).length;
        expect(report.markdown).toContain(`After 1 round and ${ownPosts} posts`);
        expect(report.markdown).toContain('since round 3');
    });

    it('attaches new information to the entities it names', async() => {
        const graph = await offlineEngine.extractGraph(SCENARIO.seed, SCENARIO.question, signal);
        const agents = await offlineEngine.castAgents(graph, SCENARIO.seed, SCENARIO.question, signal);
        const known = graph.entities.find((entity) => canSpeakKind(entity.kind));
        if (!known) throw new Error('The scenario has no speaker.');
        const context: RoundContext = { round: 0, totalRounds: 1, question: SCENARIO.question, seed: SCENARIO.seed, graph, agents, posts: [], injectedEvents: [], signal };
        const delta = await offlineEngine.mergeInformation(`${known.name} met Orla Brennick of Saltmarsh Cooperative to discuss the plan.`, context);

        expect(delta.updatedEntities.map((entity) => entity.id)).toContain(known.id);
        expect(delta.newEntities.every((entity) => !graph.entities.some((existing) => existing.id === entity.id))).toBe(true);
    });
});
