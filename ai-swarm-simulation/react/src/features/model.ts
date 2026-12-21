import type { ElementRecord, LinkRecord } from '@joint/react-plus';

/** What kind of thing an entity in the seed story is. */
export type EntityKind = 'person' | 'organization' | 'place' | 'event' | 'topic' | 'asset';

export const ENTITY_KINDS: readonly EntityKind[] = ['person', 'organization', 'place', 'event', 'topic', 'asset'];

/** How the legend and lists name a group of one kind. */
export const KIND_LABEL: Readonly<Record<EntityKind, string>> = {
    person: 'People',
    organization: 'Organisations',
    place: 'Places',
    event: 'Events',
    topic: 'Topics',
    asset: 'Assets',
};

/** Position an agent takes toward the scenario question: -1 against … 1 for. */
export type Stance = number;

/** The `data` slice of an entity node on the canvas. */
export interface EntityData {
    readonly [key: string]: unknown;
    readonly name: string;
    readonly kind: EntityKind;
    readonly summary: string;
    /** 0..1 — how much the entity moves the story; drives node size and weight. */
    readonly influence: number;
    /** Set when the entity has an active agent persona. */
    readonly isAgent: boolean;
    readonly stance: Stance;
    /** Posts this entity has authored so far (badge on the node). */
    readonly postCount: number;
    /** Timestamp of the last post, pulses the node. */
    readonly lastPostAt?: number;
    /** Its name would overlap a more influential one's: hidden until hovered or selected. */
    readonly isLabelMuted?: boolean;
    readonly lastSentiment?: number;
}

/** The `data` slice of a relationship edge. */
export interface RelationData {
    readonly [key: string]: unknown;
    readonly label: string;
    /** 0..1 — how strong the tie is; drives link opacity and spring strength. */
    readonly weight: number;
    /** Timestamp of the last message travelling along the link, and who sent it. */
    readonly pulseAt?: number;
    readonly pulseFrom?: string;
}

export type EntityCell = ElementRecord<EntityData>;
export type RelationCell = LinkRecord<RelationData>;
export type SwarmCell = EntityCell | RelationCell;

/** A persona the simulation gives to an entity. */
export interface Agent {
    readonly id: string;
    readonly entityId: string;
    readonly name: string;
    readonly role: string;
    /** 0..1: how much weight the agent carries (the speaking order, the mood, who to interview). */
    readonly influence: number;
    /** One-line voice guide ("terse, data-driven, hedges every claim"). */
    readonly voice: string;
    readonly goals: readonly string[];
    readonly stance: Stance;
}

/** One utterance on the simulated social feed. */
export interface Post {
    readonly id: string;
    readonly round: number;
    readonly agentId: string;
    readonly text: string;
    /** Id of the post this one answers, when it is a reply. */
    readonly replyTo?: string;
    /** -1..1 — tone toward the scenario, read off the text by the model. */
    readonly sentiment: number;
    readonly createdAt: number;
}

export interface RoundSummary {
    readonly index: number;
    readonly headline: string;
    /** Aggregate stance of the swarm after the round, -1..1. */
    readonly mood: number;
}

/** A page or article a tool read; shown as a link, so its url is checked (http/https) before rendering. */
export interface Source {
    readonly title: string;
    readonly url: string;
}

/** What the research step found online before the world was mapped. */
export interface Research {
    /** Short markdown brief of real-world facts, each with its source. */
    readonly brief: string;
    readonly sources: readonly Source[];
}

/** The body of one forecast (verdict, confidence, text); a world keeps a list of them as `Forecast`s. */
export interface Report {
    readonly verdict: string;
    /** 0..1 */
    readonly confidence: number;
    readonly markdown: string;
    /** What the research step read, when tools were on. */
    readonly sources?: readonly Source[];
}

/** A forecast kept in the history: the question it answered and the rounds it covered. */
export interface Forecast {
    readonly id: string;
    readonly question: string;
    readonly report: Report;
    readonly fromRound: number;
    readonly toRound: number;
}

/** A survey of the whole cast, kept in the history. */
export interface Survey {
    readonly id: string;
    readonly question: string;
    readonly round: number;
    readonly answers: ReadonlyArray<{ readonly agentId: string; readonly answer: string; readonly sentiment: Stance }>;
}

export type SimulationPhase = 'idle' | 'researching' | 'extracting' | 'casting' | 'simulating' | 'reporting' | 'done' | 'stopped' | 'error';

const RUNNING_PHASES: ReadonlySet<SimulationPhase> = new Set(['researching', 'extracting', 'casting', 'simulating', 'reporting']);

/** True while a run is in flight (Stop makes sense, settings are locked). */
export function isRunningPhase(phase: SimulationPhase): boolean {
    return RUNNING_PHASES.has(phase);
}

/** Entity kinds that get a voice: they can author posts. */
export function canSpeakKind(kind: EntityKind): boolean {
    return kind === 'person' || kind === 'organization';
}

/** Author id of injected headlines: the narrator, not an agent. */
export const WORLD_AUTHOR_ID = 'world';

/** Beyond this distance from zero an agent counts as taking a side. */
const STANCE_THRESHOLD = 0.25;

export type StanceBucket = 'for' | 'against' | 'neutral';

/** Collapses a stance into the side it takes. */
export function stanceBucket(stance: Stance): StanceBucket {
    if (stance > STANCE_THRESHOLD) return 'for';
    if (stance < -STANCE_THRESHOLD) return 'against';
    return 'neutral';
}

/** CSS colour of a stance bucket (tokens in index.css). */
export const STANCE_COLOR: Readonly<Record<StanceBucket, string>> = {
    for: 'var(--stance-for)',
    against: 'var(--stance-against)',
    neutral: 'var(--stance-neutral)',
};

/** CSS colour of an entity kind (tokens in index.css), shared by the canvas, legend, feed and cast. */
export const KIND_COLOR: Readonly<Record<EntityKind, string>> = {
    person: 'var(--kind-person)',
    organization: 'var(--kind-organization)',
    place: 'var(--kind-place)',
    event: 'var(--kind-event)',
    topic: 'var(--kind-topic)',
    asset: 'var(--kind-asset)',
};

/** Two-letter monogram of a name, for avatars and nodes. */
export function initialsOf(name: string): string {
    const words = name.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean);
    if (words.length === 0) return '?';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/** Labels of ties the conversation creates (dashed on the canvas). */
export const RALLIED_LABEL = 'rallied with';
export const CLASHED_LABEL = 'clashed with';
/** Weight of a tie the conversation created, below any fact from the seed story. */
export const CONVERSATION_WEIGHT = 0.3;

/** One id per unordered pair, so a tie between two entities exists at most once. */
export function relationId(a: string, b: string): string {
    return `rel-${[a, b].sort().join('|')}`;
}

/** Which way a verdict label points ("Likely no" → no); undefined for "Too close to call". The label and its colour both read it. */
export function verdictDirection(verdict: string): 'yes' | 'no' | undefined {
    if (/\bno\b/i.test(verdict)) return 'no';
    if (/\byes\b/i.test(verdict)) return 'yes';
    return undefined;
}

/** A swarm mood beyond ±this leans one way; inside it the call is too close. */
export const MOOD_LEAN_THRESHOLD = 0.12;
