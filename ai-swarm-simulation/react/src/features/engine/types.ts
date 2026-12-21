import type { Agent, EntityKind, Post, Report, Research, RoundSummary, Stance } from '@/features/model';

/** An entity as the engines hand it over, before it becomes a graph node. */
export interface ExtractedEntity {
    readonly id: string;
    readonly name: string;
    readonly kind: EntityKind;
    readonly summary: string;
    readonly influence: number;
    readonly stance: Stance;
}

export interface ExtractedRelation {
    readonly id: string;
    readonly source: string;
    readonly target: string;
    readonly label: string;
    readonly weight: number;
}

export interface WorldGraph {
    readonly entities: readonly ExtractedEntity[];
    readonly relations: readonly ExtractedRelation[];
}

/** Everything a round needs to read: the world so far. */
export interface RoundContext {
    readonly round: number;
    readonly totalRounds: number;
    readonly question: string;
    readonly seed: string;
    readonly graph: WorldGraph;
    readonly agents: readonly Agent[];
    readonly posts: readonly Post[];
    /** Headlines the user injected since the previous round (god's-eye events). */
    readonly injectedEvents: readonly string[];
    readonly signal: AbortSignal;
    /** What the research step found online, when tools were on. */
    readonly research?: Research | null;
}

export interface RoundResult {
    readonly posts: readonly Post[];
    /** Relations the conversation created (a reply between strangers, a new alliance). */
    readonly newRelations: readonly ExtractedRelation[];
    /** Updated stances after the round, by agent id. */
    readonly stances: Readonly<Record<string, Stance>>;
    readonly summary: RoundSummary;
}

/** What merging new information into an existing world changes. */
export interface WorldDelta {
    /** Entities the text introduced (ids not in the world yet). */
    readonly newEntities: readonly ExtractedEntity[];
    /** Existing entities the text said something new about: refreshed summary and stance. */
    readonly updatedEntities: readonly ExtractedEntity[];
    /** Ties the text created between entities (existing or new). */
    readonly newRelations: readonly ExtractedRelation[];
    /** One line for the feed and the status ("Taxi union calls off the strike"). */
    readonly headline: string;
}

/** One agent's answer to a survey question. */
export interface SurveyAnswer {
    readonly agentId: string;
    readonly answer: string;
    readonly sentiment: Stance;
}

/**
 * The simulation pipeline, in the order the orchestrator calls it. The built-in
 * engine answers synchronously-fast and deterministically; the LLM engine
 * answers with model calls. Both honour `signal`.
 */
export interface SimulationEngine {
    /** `onProgress` receives the entities found so far while a streaming engine is still answering. */
    readonly extractGraph: (seed: string, question: string, signal: AbortSignal, onProgress?: (entities: readonly ExtractedEntity[]) => void) => Promise<WorldGraph>;
    readonly castAgents: (graph: WorldGraph, seed: string, question: string, signal: AbortSignal) => Promise<readonly Agent[]>;
    readonly runRound: (context: RoundContext) => Promise<RoundResult>;
    readonly writeReport: (context: RoundContext, rounds: readonly RoundSummary[]) => Promise<Report>;
    readonly interview: (agent: Agent, question: string, context: RoundContext) => Promise<string>;
    /**
     * Reads new information against the existing world and says what it changes:
     * names that match existing entities attach to them, the rest become new nodes.
     */
    readonly mergeInformation: (text: string, context: RoundContext) => Promise<WorldDelta>;
    /** Asks every agent the same question; each answers in character. */
    readonly survey: (question: string, context: RoundContext) => Promise<readonly SurveyAnswer[]>;
    /**
     * Looks up the real world behind the story with the enabled tools (links,
     * web search, Wikipedia, MCP servers) before it is mapped. Absent when the
     * engine has no tools; `null` when nothing useful was found.
     */
    readonly research?: (seed: string, question: string, signal: AbortSignal) => Promise<Research | null>;
}

/** Where engines report what they are doing (model calls, fallbacks), for the monitor. */
export interface EngineEvents {
    readonly info: (text: string) => void;
    readonly warn: (text: string) => void;
    /** A model call started; several may run at once. The UI shows a live timer while any is in flight. */
    readonly modelCall: (label: string, modelId: string) => void;
    /** A model call ended: answered, failed (another model takes over), or cancelled (it lost a race). */
    readonly modelDone: (label: string, modelId: string, ms: number, tokens: number, outcome: 'answered' | 'failed' | 'cancelled') => void;
}

