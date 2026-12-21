import type { Agent, Post, Research, RoundSummary } from '@/features/model';
import { WORLD_AUTHOR_ID } from '@/features/model';
import { INPUT_LIMITS } from '@/features/llm/models';
import { researchNotes } from './research-notes';
import type { ExtractedEntity, WorldGraph } from './types';

/**
 * The prompts of the language-model engine, one builder per step, in pipeline
 * order. They follow the MiroFish pipeline: typed entity graph → personas →
 * social rounds over a recommended feed → a god's-eye forecast quoting agents.
 * Every user-supplied string is cut to its input limit here.
 */

const SEED_LIMIT = INPUT_LIMITS.seed;
/** Feed posts the forecast reads: the latest ones carry the run's conclusion. */
const FORECAST_FEED_SIZE = 60;

/** How a post's author reads in a prompt (injected events are "Breaking"). */
function authorName(post: Post, agents: readonly Agent[]): string {
    if (post.agentId === WORLD_AUTHOR_ID) return 'Breaking';
    return agents.find((agent) => agent.id === post.agentId)?.name ?? post.agentId;
}

/** Mapping the world: the story becomes typed entities and relations. */
export function mapPrompt(seed: string, question: string, size: { readonly minEntities: number; readonly maxEntities: number; readonly minRelations: number }): string {
    return `Seed story:\n"""${seed.slice(0, SEED_LIMIT)}"""\n\n`
        + `Question the simulation must answer: ${question}\n\n`
        + 'Extract the world as a graph. Entities are the real actors and objects of the story (people, organisations, places, events, topics, assets); '
        + 'list the main actors first. People and organisations will become agents who post on social media, so give them an initial stance toward the question. '
        + `Return ${size.minEntities} to ${size.maxEntities} entities: if the story names fewer, add the members of the public it clearly implies (residents, members, customers of the named places and organisations). `
        + `Relations connect entity ids with a short verb phrase; return at least ${size.minRelations} of them, every one grounded in the story.`;
}

/** Casting: one batch of speaking entities gets personas and stances. */
export function castPrompt(seed: string, question: string, batch: readonly ExtractedEntity[]): string {
    const roster = batch.map((entity) => `- ${entity.id}: ${entity.name} (${entity.kind}, first read of stance ${entity.stance.toFixed(2)}) — ${entity.summary}`).join('\n');
    return `Seed story:\n"""${seed.slice(0, SEED_LIMIT)}"""\n\n`
        + `Question: ${question}\n\n`
        + `Give each of these entities a social-media persona (role, voice, goals, stance toward the outcome in the question):\n${roster}\n\n`
        + 'Stances must differ the way the story says these actors differ: supporters positive, opponents negative, the undecided near zero. '
        + 'Return one agent per entity id, in the same order.';
}

interface RoundPromptInput {
    readonly question: string;
    readonly round: number;
    readonly totalRounds: number;
    /** The agents this call writes for. */
    readonly batch: readonly Agent[];
    /** Every agent, to name the authors of feed posts. */
    readonly agents: readonly Agent[];
    readonly feed: readonly Post[];
    readonly injectedEvents: readonly string[];
    /** True when other calls write for the rest of the acting agents. */
    readonly isOneOfSeveral: boolean;
    readonly maxNewRelations: number;
}

/** A round: one batch of acting agents reads the feed and posts. */
export function roundPrompt(input: RoundPromptInput): string {
    const { question, round, totalRounds, batch, agents, feed, injectedEvents, isOneOfSeveral, maxNewRelations } = input;
    const roster = batch.map((agent) => `- ${agent.id} | ${agent.name} | ${agent.role} | voice: ${agent.voice} | goals: ${agent.goals.join('; ')} | stance ${agent.stance.toFixed(2)}`).join('\n');
    const feedText = feed.length ? feed.map((post) => `${post.id} | ${authorName(post, agents)} | ${post.text}`).join('\n') : '(empty — this is the opening round)';
    const breaking = injectedEvents.length ? `\nBreaking events everyone just saw:\n${injectedEvents.map((event) => `- ${event.slice(0, INPUT_LIMITS.headline)}`).join('\n')}\n` : '';
    return `Question under simulation: ${question.slice(0, INPUT_LIMITS.question)}\nRound ${round} of ${totalRounds}.\n\n`
        + `Agents acting this round${isOneOfSeveral ? ' (you write for this group; others write for the rest of the swarm)' : ''}:\n${roster}\n\n`
        + `Recent feed (id | author | text):\n${feedText}\n${breaking}\nWrite exactly one post per acting agent, about half of them replies to feed posts (set replyTo). `
        + `Agents may shift stance a little after reading the feed; return every acting agent's new stance. Add at most ${maxNewRelations} new relations only when two entities interact for the first time (label like "clashed with" / "backed"). `
        + 'Give the round a headline and the overall mood of these agents.';
}

/** What the forecast reads: the question, the research, the rounds, the final stances and the feed. */
export function forecastEvidence(question: string, research: Research | null | undefined, rounds: readonly RoundSummary[], agents: readonly Agent[], posts: readonly Post[]): string {
    return `The question injected into the world: ${question}${researchNotes(research)}\n\n`
        + `Round headlines:\n${rounds.map((round) => `R${round.index} (mood ${round.mood.toFixed(2)}): ${round.headline}`).join('\n')}\n\n`
        + `Final stances:\n${agents.map((agent) => `- ${agent.name}: ${agent.stance.toFixed(2)}`).join('\n')}\n\n`
        + `Feed (author | text):\n${posts.slice(-FORECAST_FEED_SIZE).map((post) => `${authorName(post, agents)} | ${post.text}`).join('\n')}`;
}

/** The forecast's first half: what happened, how each camp reacted, the verdict. */
export function verdictPrompt(evidence: string): string {
    return `You are writing a FUTURE PREDICTION REPORT with a god's-eye view of a simulated world. ${evidence}\n\n`
        + 'Write 2-3 short bold-led paragraphs: what happened under these conditions and how each camp reacted. '
        + 'Quote agents verbatim as block quotes. Give a verdict and a confidence: the verdict label must say what your paragraphs conclude (if they say it fails, the label says so), and a confident call is not "Too close to call".';
}

/** The forecast's second half, written in parallel: trends, risks, what would change the outcome. */
export function outlookPrompt(evidence: string): string {
    return `You are writing the closing section of a FUTURE PREDICTION REPORT about a simulated world. ${evidence}\n\n`
        + 'Write 2 short bold-led paragraphs: which trends and risks the rehearsal reveals, and what would change the outcome. '
        + 'No headings, no verdict.';
}

/** Adding information: new text is matched against the world's entities. */
export function mergePrompt(graph: WorldGraph, question: string, text: string): string {
    const world = graph.entities.map((entity) => `${entity.id} | ${entity.name} | ${entity.kind} | ${entity.stance.toFixed(2)}`).join('\n');
    return `A simulated world already contains these entities (id | name | kind | stance):\n${world}\n\n`
        + `Question under simulation: ${question.slice(0, INPUT_LIMITS.question)}\n\n`
        + `New information arrived:\n<<<\n${text.slice(0, INPUT_LIMITS.seed)}\n>>>\n\n`
        + 'Merge it into the world. Reuse an existing id for every entity the text refers to, even by alias, title or partial name; '
        + 'invent a slug only for genuinely new actors. Return updated stance and summary for the entities the text changes, relations the text establishes (existing ids on both ends), and a headline.';
}

/** A survey: one batch of agents answers the same question in character. */
export function surveyPrompt(simulationQuestion: string, pollQuestion: string, batch: readonly Agent[]): string {
    const roster = batch.map((agent) => `- ${agent.id} | ${agent.name} | ${agent.role} | voice: ${agent.voice} | stance ${agent.stance.toFixed(2)}`).join('\n');
    return `Question under simulation: ${simulationQuestion.slice(0, INPUT_LIMITS.question)}\n\n`
        + `A pollster asks every agent: "${pollQuestion.slice(0, INPUT_LIMITS.interview)}"\n\n`
        + `Agents:\n${roster}\n\n`
        + 'Return one short answer per agent, in character, with the sentiment it carries.';
}

/** An interview: the agent's persona, as the system prompt. */
export function interviewSystem(agent: Agent, simulationQuestion: string): string {
    return `You are ${agent.name}, ${agent.role}. Voice: ${agent.voice}. Goals: ${agent.goals.join('; ')}. Your stance toward "${simulationQuestion}" is ${agent.stance.toFixed(2)} (-1 against, 1 for). `
        + 'Stay in character; never mention being simulated.';
}

/** An interview: the agent's own posts, then the question. */
export function interviewPrompt(ownPosts: readonly string[], question: string): string {
    return `Your own posts so far:\n${ownPosts.length ? ownPosts.map((text) => `- ${text}`).join('\n') : '(none yet)'}\n\n`
        + `An interviewer asks: ${question.slice(0, INPUT_LIMITS.interview)}`;
}
