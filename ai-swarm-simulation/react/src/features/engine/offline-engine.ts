import { CLASHED_LABEL, CONVERSATION_WEIGHT, RALLIED_LABEL, WORLD_AUTHOR_ID, relationId, stanceBucket, type Agent, type Post, type Stance } from '@/features/model';
import { createRandom, hashSeed, type Random } from './prng';
import { findScenarioBySeed, type Scenario, type ScenarioEntity } from './scenarios';
import { extractWorldGraph, matchEntityName } from './text-extract';
import { type ExtractedEntity, type ExtractedRelation, type SimulationEngine, type WorldGraph } from './types';
import { canSpeakKind } from '@/features/model';
import { MOOD_LEAN_THRESHOLD } from '@/features/model';
import { plural } from '@/features/plural';

/**
 * The built-in engine: no network, no key, fully deterministic. Agents speak
 * from the seed story (bundled talking points or sentences that mention them),
 * reply to each other, and shift stance with a bounded-confidence opinion model
 * weighted by influence. The forecast is read off the swarm's final mood.
 * ponytail: a rule engine, not intelligence — the LLM engine is the upgrade path.
 */

/** How strongly a neighbour's opinion pulls on an agent per round. */
const PULL = 0.09;
/** Recent posts an agent may reply to (from earlier rounds and from this one). */
const REPLY_WINDOW = 12;
/** Agents farther apart than this in stance stop influencing each other (bounded confidence). */
const CONFIDENCE_BOUND = 0.75;
/** Influential agents are stubborn: at influence 1 they move at this fraction of the pull. */
const STUBBORNNESS = 0.65;
/** Share of agents that act in a round, scaled by influence. */
const ACTIVITY_BASE = 0.55;
/** Minimum time between two simulated posts, so the feed reads in order. */
const POST_SPACING_MS = 1;

const AGREE = ['Exactly this.', 'Hard to argue with', 'Finally someone says it:', 'Co-signed.', 'This is the point people miss —', 'Worth repeating:'];
const DISAGREE = ['Respectfully, no.', 'That is not what the numbers say.', 'I keep hearing this and it keeps being wrong.', 'Let’s be honest about what this means:', 'Strong disagree.', 'Convenient framing.'];
const HEDGE = ['Reading both sides of this today.', 'Not sure anyone has the full picture yet.', 'Noting for the record:', 'A quieter take:', 'Something people are not saying:'];
const CONNECTIVES = ['Today:', 'Update —', 'Quick thread:', 'Said it before, saying it again:', 'On the record:'];

interface Speaker {
    readonly entity: ExtractedEntity;
    readonly points: readonly string[];
    readonly role: string;
    readonly voice: string;
    readonly goals: readonly string[];
}

function isScenarioEntity(entity: ExtractedEntity): entity is ScenarioEntity {
    return 'talkingPoints' in entity;
}

/** Sentences of the seed that mention the entity, used as talking points when nothing is bundled. */
// ponytail: one-entry cache; a run reads one seed for thousands of speakers.
let splitCache: { readonly seed: string; readonly sentences: readonly string[] } | null = null;

function seedSentences(seed: string): readonly string[] {
    if (splitCache?.seed !== seed) splitCache = { seed, sentences: seed.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/) };
    return splitCache.sentences;
}

function sentencesAbout(seed: string, name: string): string[] {
    return seedSentences(seed)
        .filter((sentence) => sentence.includes(name))
        .map((sentence) => sentence.trim())
        .slice(0, 4);
}

/**
 * What the story says about a name, or about the longest leading part of it the
 * story mentions: "Quay District resident 3" talks about the Quay District.
 */
function talkingPointsFor(seed: string, name: string): string[] {
    const words = name.split(' ');
    for (let length = words.length; length > 0; length--) {
        const points = sentencesAbout(seed, words.slice(0, length).join(' '));
        if (points.length > 0) return points;
    }
    return [];
}

function toSpeaker(entity: ExtractedEntity, seed: string): Speaker {
    if (isScenarioEntity(entity) && entity.talkingPoints.length > 0) {
        return { entity, points: entity.talkingPoints, role: entity.role, voice: entity.voice, goals: entity.goals };
    }
    const points = talkingPointsFor(seed, entity.name);
    return {
        entity,
        points: points.length > 0 ? points : [`${entity.name} has not said anything new yet.`],
        role: entity.kind === 'organization' ? 'Organisation' : 'Participant',
        voice: entity.kind === 'organization' ? 'official account, measured' : 'first person, plain-spoken',
        goals: ['Shape how the story is read'],
    };
}

function stanceWord(stance: Stance): string {
    const bucket = stanceBucket(stance);
    return bucket === 'neutral' ? 'undecided' : bucket;
}

function describeMood(mood: number): string {
    if (mood > 0.35) return 'the swarm leans clearly in favour';
    if (mood > MOOD_LEAN_THRESHOLD) return 'the swarm leans mildly in favour';
    if (mood < -0.35) return 'the swarm leans clearly against';
    if (mood < -MOOD_LEAN_THRESHOLD) return 'the swarm leans mildly against';
    return 'the swarm is split';
}

function weightedMood(agents: readonly Agent[]): number {
    let total = 0;
    let weight = 0;
    for (const agent of agents) {
        const influence = agent.influence;
        total += agent.stance * influence;
        weight += influence;
    }
    return weight === 0 ? 0 : total / weight;
}


/** A talking point the agent has not used yet in this run; falls back to any once all are spent. */
function freshPoint(random: Random, speaker: Speaker, said: readonly string[]): string {
    const unused = speaker.points.filter((point) => !said.some((text) => text.includes(point)));
    return random.pick(unused.length > 0 ? unused : speaker.points);
}

function composeOriginal(random: Random, speaker: Speaker, stance: Stance, said: readonly string[]): string {
    const point = freshPoint(random, speaker, said);
    const opener = random.next() < 0.35 ? `${random.pick(CONNECTIVES)} ` : '';
    const closer = random.next() < 0.3 ? ` ${closingLine(random, stance)}` : '';
    return `${opener}${point}${closer}`;
}

function closingLine(random: Random, stance: Stance): string {
    if (stance > 0.3) return random.pick(['This is how it goes through.', 'The direction is clear.', 'Mark the date.']);
    if (stance < -0.3) return random.pick(['This is not going through as written.', 'Watch the quiet votes.', 'Nobody has made the case yet.']);
    return random.pick(['I could be convinced either way.', 'Ask me again next week.', 'Both camps are overclaiming.']);
}

function composeReply(random: Random, speaker: Speaker, stance: Stance, targetAgent: Agent, said: readonly string[]): string {
    const gap = Math.abs(stance - targetAgent.stance);
    const reaction = gap < 0.5 ? random.pick(AGREE) : gap > 1 ? random.pick(DISAGREE) : random.pick(HEDGE);
    return `@${handle(targetAgent.name)} ${reaction} ${freshPoint(random, speaker, said)}`;
}

function handle(name: string): string {
    return name.replace(/[^A-Za-z0-9]+/g, '');
}

/** Picks who acts this round: influence and a per-round seed decide, activity dips at "night" rounds. */
function sampleActive(random: Random, agents: readonly Agent[], round: number): Agent[] {
    const nightDip = round % 4 === 3 ? 0.55 : 1;
    const active = agents.filter((agent) => random.next() < (ACTIVITY_BASE * nightDip + 0.35 * agent.influence));
    return active.length > 0 ? active : [random.pick(agents)];
}

function updateStances(agents: readonly Agent[], relations: readonly ExtractedRelation[], posts: readonly Post[], random: Random, shocks: readonly string[]): Record<string, Stance> {
    const byEntity = new Map(agents.map((agent) => [agent.entityId, agent]));
    const byId = new Map(agents.map((agent) => [agent.id, agent]));
    // Each entity's ties, built once: a world of thousands must not scan every tie for every agent.
    const tiesOf = new Map<string, { readonly otherId: string; readonly weight: number }[]>();
    const addTie = (id: string, otherId: string, weight: number) => {
        const ties = tiesOf.get(id);
        if (ties) ties.push({ otherId, weight });
        else tiesOf.set(id, [{ otherId, weight }]);
    };
    for (const relation of relations) {
        addTie(relation.source, relation.target, relation.weight);
        addTie(relation.target, relation.source, relation.weight);
    }
    const next: Record<string, Stance> = {};
    const recent = posts.slice(-40);
    for (const agent of agents) {
        let pull = 0;
        for (const tie of tiesOf.get(agent.entityId) ?? []) {
            const other = byEntity.get(tie.otherId);
            if (!other || Math.abs(other.stance - agent.stance) > CONFIDENCE_BOUND) continue;
            pull += tie.weight * other.influence * (other.stance - agent.stance);
        }
        for (const post of recent) {
            const author = byId.get(post.agentId);
            if (!author || author.id === agent.id || Math.abs(author.stance - agent.stance) > CONFIDENCE_BOUND) continue;
            pull += 0.25 * author.influence * (author.stance - agent.stance);
        }
        // A god's-eye headline shakes everyone a little, in a direction read off its words.
        const shock = shocks.reduce((sum, headline) => sum + shockDirection(headline) * 0.25, 0);
        const noise = random.noise() * 0.04;
        const give = 1 - STUBBORNNESS * agent.influence;
        next[agent.id] = clamp(agent.stance + PULL * give * pull + shock + noise);
    }
    return next;
}

function shockDirection(headline: string): number {
    if (/\b(approv|pass|win|support|success|surge|deal|agree|open|rescu|found)\w*/i.test(headline)) return 1;
    if (/\b(reject|fail|collapse|strike|scandal|leak|delay|resign|crash|storm|dark|lost)\w*/i.test(headline)) return -1;
    return 0;
}

function clamp(value: number): number {
    return Math.max(-1, Math.min(1, value));
}

function buildGraph(seed: string, question: string): WorldGraph {
    const scenario: Scenario | undefined = findScenarioBySeed(seed);
    if (scenario) return { entities: scenario.entities, relations: scenario.relations };
    return extractWorldGraph(seed, question);
}

export const offlineEngine: SimulationEngine = {
    async extractGraph(seed, question) {
        return buildGraph(seed, question);
    },

    async castAgents(graph, seed, question) {
        const random = createRandom(hashSeed(`${question}|cast`));
        return graph.entities
            .filter((entity) => canSpeakKind(entity.kind))
            .map((entity) => {
                const speaker = toSpeaker(entity, seed);
                const jitter = random.noise() * 0.1;
                return {
                    id: `agent-${entity.id}`,
                    entityId: entity.id,
                    name: entity.name,
                    role: speaker.role || (entity.kind === 'organization' ? 'Organisation' : 'Participant'),
                    influence: entity.influence,
                    voice: speaker.voice,
                    goals: speaker.goals,
                    stance: clamp(entity.stance + jitter),
                };
            });
    },

    async runRound(context) {
        const { round, agents, graph, question, seed, posts, injectedEvents } = context;
        const random = createRandom(hashSeed(`${question}|round-${round}`));
        const bundled = findScenarioBySeed(seed)?.entities ?? [];
        const bundledById = new Map(bundled.map((entity) => [entity.id, entity]));
        const speakers = new Map(graph.entities.map((entity) => [entity.id, toSpeaker(bundledById.get(entity.id) ?? entity, seed)]));
        const agentById = new Map(agents.map((agent) => [agent.id, agent]));
        // What each agent already said, so it does not repeat itself; built once, not per speaker.
        const saidBy = new Map<string, string[]>();
        for (const post of posts) {
            const said = saidBy.get(post.agentId);
            if (said) said.push(post.text);
            else saidBy.set(post.agentId, [post.text]);
        }
        const stances = updateStances(agents, graph.relations, posts, random, injectedEvents);
        const active = sampleActive(random, agents, round);
        const newPosts: Post[] = [];
        const newRelations: ExtractedRelation[] = [];
        const existing = new Set(graph.relations.map((relation) => relationId(relation.source, relation.target)));
        const createdAt = Date.now();

        injectedEvents.forEach((headline, index) => {
            newPosts.push({ id: `post-${round}-event-${index}`, round, agentId: WORLD_AUTHOR_ID, text: headline, sentiment: shockDirection(headline), createdAt: createdAt + index });
        });

        active.forEach((agent, index) => {
            const speaker = speakers.get(agent.entityId);
            if (!speaker) return;
            const stance = stances[agent.id] ?? agent.stance;
            // The latest posts only: scanning everything said so far, for every speaker, is quadratic in a big world.
            const replyPool = [...posts.slice(-REPLY_WINDOW), ...newPosts.slice(-REPLY_WINDOW)].filter((post) => post.agentId !== agent.id && post.agentId !== WORLD_AUTHOR_ID);
            const shouldReply = replyPool.length > 0 && random.next() < 0.45;
            const target = shouldReply ? random.pick(replyPool) : undefined;
            const targetAgent = target ? agentById.get(target.agentId) : undefined;
            const said = saidBy.get(agent.id) ?? [];
            const text = target && targetAgent ? composeReply(random, speaker, stance, targetAgent, said) : composeOriginal(random, speaker, stance, said);
            newPosts.push({
                id: `post-${round}-${agent.id}`,
                round,
                agentId: agent.id,
                text,
                replyTo: target?.id,
                sentiment: stance,
                createdAt: createdAt + (injectedEvents.length + index) * POST_SPACING_MS,
            });
            if (targetAgent) {
                const id = relationId(agent.entityId, targetAgent.entityId);
                if (!existing.has(id)) {
                    existing.add(id);
                    newRelations.push({ id, source: agent.entityId, target: targetAgent.entityId, label: stance * targetAgent.stance >= 0 ? RALLIED_LABEL : CLASHED_LABEL, weight: CONVERSATION_WEIGHT });
                }
            }
        });

        const updatedAgents = agents.map((agent) => ({ ...agent, stance: stances[agent.id] ?? agent.stance }));
        const mood = weightedMood(updatedAgents);
        const loudest = [...active].sort((a, b) => b.influence - a.influence)[0];
        return {
            posts: newPosts,
            newRelations,
            stances,
            summary: {
                index: round,
                headline: `${loudest ? `${loudest.name} sets the tone` : 'A quiet round'}; ${describeMood(mood)} (${newPosts.length} posts).`,
                mood,
            },
        };
    },

    async writeReport(context, rounds) {
        const { agents, question, graph } = context;
        // A forecast covers its own rounds only: a later question must not count the earlier question's posts.
        const firstRound = rounds[0]?.index ?? 1;
        const posts = context.posts.filter((post) => post.round >= firstRound);
        const mood = weightedMood(agents);
        const first = rounds[0]?.mood ?? 0;
        const drift = mood - first;
        const polarisation = Math.sqrt(agents.reduce((sum, agent) => sum + (agent.stance - mood) ** 2, 0) / Math.max(1, agents.length));
        const confidence = Math.max(0.3, Math.min(0.92, 0.45 + Math.abs(mood) * 0.6 - polarisation * 0.25));
        // Below even odds the call is only a lean, and the label says so.
        const strength = confidence < 0.5 ? 'Leans' : 'Likely';
        const verdict = mood > MOOD_LEAN_THRESHOLD ? `${strength} yes` : mood < -MOOD_LEAN_THRESHOLD ? `${strength} no` : 'Too close to call';
        const byInfluence = [...agents].sort((a, b) => b.influence - a.influence);
        const entityById = new Map(graph.entities.map((entity) => [entity.id, entity]));
        const movers = [...agents].map((agent) => ({ agent, start: entityById.get(agent.entityId)?.stance ?? 0 })).sort((a, b) => Math.abs(b.agent.stance - b.start) - Math.abs(a.agent.stance - a.start)).slice(0, 3);
        const quotes = pickQuotes(posts, agents, 3);
        const markdown = [
            `**Question.** ${question}`,
            '',
            `**Verdict: ${verdict}.** After ${plural(rounds.length, 'round')} and ${plural(posts.length, 'post')}, ${describeMood(mood)} (mood ${formatSigned(mood)}, moved ${formatSigned(drift)} since round ${firstRound}). Polarisation is ${polarisation > 0.55 ? 'high: two camps talking past each other' : polarisation > 0.3 ? 'moderate' : 'low: the swarm converged'}.`,
            '',
            '**Who moved the room.** ' + byInfluence.slice(0, 3).map((agent) => `${agent.name} (${stanceWord(agent.stance)})`).join(', ') + ' carried the most weight. ' + (movers[0] ? `The biggest shift came from ${movers.map(({ agent, start }) => `${agent.name} (${formatSigned(start)} → ${formatSigned(agent.stance)})`).join(', ')}.` : ''),
            '',
            '**What the agents said.**',
            ...quotes.flatMap((quote) => ['', `> “${quote.text}” — ${quote.author}`]),
            '',
            '**Trajectory.** ' + rounds.map((round) => `R${round.index} ${formatSigned(round.mood)}`).join(' · '),
            '',
            `**Risks to this forecast.** ${riskLine(polarisation, drift)} Built-in engine: agents reason from the seed text with a rule-based opinion model; connect a language model for grounded personas and free-form debate.`,
        ].join('\n');
        return { verdict, confidence, markdown };
    },

    async mergeInformation(text, context) {
        const { graph, question } = context;
        const fresh = extractWorldGraph(text, question);
        const idMap = new Map<string, string>();
        const newEntities: ExtractedEntity[] = [];
        const updatedEntities: ExtractedEntity[] = [];
        for (const entity of fresh.entities) {
            const existingId = matchEntityName(entity.name, graph.entities);
            if (existingId) {
                idMap.set(entity.id, existingId);
                const existing = graph.entities.find((candidate) => candidate.id === existingId);
                if (existing) {
                    // New text shifts an existing entity's stance a little and refreshes what we know.
                    updatedEntities.push({ ...existing, summary: entity.summary, stance: clamp(existing.stance * 0.7 + entity.stance * 0.3) });
                }
            } else {
                const id = graph.entities.some((candidate) => candidate.id === entity.id) ? `${entity.id}-${graph.entities.length + newEntities.length}` : entity.id;
                idMap.set(entity.id, id);
                newEntities.push({ ...entity, id });
            }
        }
        const known = new Set(graph.relations.map((relation) => relationId(relation.source, relation.target)));
        const newRelations: ExtractedRelation[] = [];
        for (const relation of fresh.relations) {
            const source = idMap.get(relation.source);
            const target = idMap.get(relation.target);
            if (!source || !target || source === target) continue;
            const id = relationId(source, target);
            if (known.has(id)) continue;
            known.add(id);
            newRelations.push({ id, source, target, label: relation.label, weight: 0.5 });
        }
        const headline = text.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0].slice(0, 140);
        return { newEntities, updatedEntities, newRelations, headline };
    },

    async survey(question, context) {
        const entityById = new Map([...context.graph.entities, ...(findScenarioBySeed(context.seed)?.entities ?? [])].map((entity) => [entity.id, entity]));
        return context.agents.map((agent) => {
            const random = createRandom(hashSeed(`${agent.id}|survey|${question}`));
            const entity = entityById.get(agent.entityId);
            const speaker = toSpeaker(entity ?? { id: agent.entityId, name: agent.name, kind: 'person', summary: '', influence: 0.5, stance: agent.stance }, context.seed);
            const bucket = stanceBucket(agent.stance);
            const lead = bucket === 'for' ? random.pick(['Yes.', 'Count me in favour.', 'I would say yes.']) : bucket === 'against' ? random.pick(['No.', 'Not as it stands.', 'I would say no.']) : random.pick(['Undecided.', 'It depends.', 'Ask me after the vote.']);
            return { agentId: agent.id, answer: `${lead} ${random.pick(speaker.points)}`, sentiment: agent.stance };
        });
    },

    async interview(agent, question, context) {
        const random = createRandom(hashSeed(`${agent.id}|${question}`));
        // The interview may run after the orchestrator is gone, so rebuild the speaker from the seed.
        const entity =
            findScenarioBySeed(context.seed)?.entities.find((candidate) => candidate.id === agent.entityId) ??
            context.graph.entities.find((candidate) => candidate.id === agent.entityId) ??
            { id: agent.entityId, name: agent.name, kind: 'person' as const, summary: '', influence: 0.5, stance: agent.stance };
        const speaker = toSpeaker(entity, context.seed);
        const said = context.posts.filter((post) => post.agentId === agent.id).map((post) => post.text);
        const bucket = stanceBucket(agent.stance);
        const position = bucket === 'for' ? 'I am for it.' : bucket === 'against' ? 'I am against it.' : 'I have not decided.';
        const point = freshPoint(random, speaker, said);
        // ponytail: a scripted reply keyed on the question's intent; a model gives a real one.
        if (/\b(why|how come|reason)\b/i.test(question)) {
            return `${position} The reason is simple: ${lowerFirst(point)}`;
        }
        if (/\b(change|drop|convince|reconsider|what would|would you)\b/i.test(question)) {
            const goal = speaker.goals[0] ? lowerFirst(speaker.goals[0]) : 'what I came here for';
            return `Show me that ${goal} is at risk and I will think again. Until then: ${lowerFirst(point)}`;
        }
        if (/\b(who|which|whom)\b/i.test(question)) {
            return `${random.pick(['Ask the people who were in the room.', 'Everyone involved knows where I stand.', 'The names are public.'])} ${point}`;
        }
        const lead = random.pick(['You ask a fair question.', 'I will say what I said in public.', 'Off the record, same as on it:', 'Short answer first:']);
        return `${lead} ${position} ${point}`;
    },
};

function lowerFirst(text: string): string {
    return text.charAt(0).toLowerCase() + text.slice(1);
}

function pickQuotes(posts: readonly Post[], agents: readonly Agent[], count: number): { text: string; author: string }[] {
    const picked: { text: string; author: string }[] = [];
    const seen = new Set<string>();
    for (const post of [...posts].reverse()) {
        if (post.agentId === WORLD_AUTHOR_ID || post.replyTo || seen.has(post.agentId)) continue;
        const author = agents.find((agent) => agent.id === post.agentId);
        if (!author) continue;
        seen.add(post.agentId);
        picked.push({ text: post.text, author: author.name });
        if (picked.length === count) break;
    }
    return picked;
}

function riskLine(polarisation: number, drift: number): string {
    if (polarisation > 0.55) return 'A polarised swarm can flip on one event; the forecast is only as stable as the loudest camp.';
    if (Math.abs(drift) > 0.3) return 'Opinion moved a lot during the run, so more rounds could move it further.';
    return 'The swarm settled early; the main risk is an outside event the seed does not describe.';
}

function formatSigned(value: number): string {
    return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`;
}

