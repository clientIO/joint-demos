import { z } from 'zod';
import { ENTITY_KINDS } from '@/features/model';

/** The JSON shapes the engine asks models for (validated with zod as they come back). */

export const MAX_ENTITIES = 32;

export const MAX_RELATIONS = 64;

export const MAX_MERGED = 10;

export const MAX_GOALS = 3;
/** Ties a single round may add, across all its batches. */
export const MAX_ROUND_RELATIONS = 4;
/** Ties one batch may propose when a round is split across several calls. */
export const MAX_BATCH_RELATIONS = 2;
/** Interview answers with tools come back as free text: cap them like the structured ones. */
export const INTERVIEW_ANSWER_LIMIT = 600;
/*
 * List caps live in descriptions and are enforced by slicing, never as
 * `maxItems` in the schema: Gemini rejects a schema with large `maxItems` on
 * nested arrays (400 INVALID_ARGUMENT), and a model that returns one item too
 * many should be trimmed, not failed.
 */

const kindSchema = z.enum(ENTITY_KINDS);

export const graphSchema = z.object({
    entities: z.array(z.object({
        id: z.string().describe('kebab-case slug'),
        name: z.string(),
        kind: kindSchema,
        summary: z.string().describe('one sentence, <= 140 chars'),
        influence: z.number().min(0).max(1),
        stance: z.number().min(-1).max(1).describe('-1 against the question outcome, 1 for it, 0 neutral/unknown'),
    })).describe('main actors first; the prompt says how many'),
    relations: z.array(z.object({
        source: z.string(),
        target: z.string(),
        label: z.string().describe('short verb phrase, lowercase, <= 5 words'),
        weight: z.number().min(0).max(1),
    })).describe('the prompt says how many'),
});

export const castSchema = z.object({
    agents: z.array(z.object({
        entityId: z.string(),
        role: z.string().describe('<= 6 words'),
        voice: z.string().describe('how they write online, <= 12 words'),
        goals: z.array(z.string()).describe('at most 3'),
        stance: z.number().min(-1).max(1).describe('-1 strongly against the outcome in the question, 0 undecided, +1 strongly for it; read it from what the story says this actor wants, most actors sit between -0.8 and 0.8'),
    })),
});

export const roundSchema = z.object({
    posts: z.array(z.object({
        agentId: z.string(),
        text: z.string().describe('<= 220 chars, in the agent voice, first person, no hashtags spam'),
        replyTo: z.string().optional().describe('id of a feed post this answers'),
        sentiment: z.number().min(-1).max(1),
    })),
    stances: z.array(z.object({ agentId: z.string(), stance: z.number().min(-1).max(1) })),
    newRelations: z.array(z.object({ source: z.string(), target: z.string(), label: z.string(), weight: z.number().min(0).max(1) })).describe('at most 4'),
    headline: z.string().describe('one line summarising the round, <= 120 chars'),
    mood: z.number().min(-1).max(1),
});

export const mergeSchema = z.object({
    entities: z.array(z.object({
        id: z.string().describe('an EXISTING entity id when the text is about that entity (also under an alias or partial name), otherwise a new kebab-case slug'),
        name: z.string(),
        kind: kindSchema,
        summary: z.string().describe('one sentence with what is now known, <= 140 chars'),
        influence: z.number().min(0).max(1),
        stance: z.number().min(-1).max(1),
    })).describe(`at most ${MAX_MERGED}`),
    relations: z.array(z.object({ source: z.string(), target: z.string(), label: z.string(), weight: z.number().min(0).max(1) })).describe(`at most ${MAX_MERGED}`),
    headline: z.string().describe('one line, <= 120 chars'),
});

export const surveySchema = z.object({
    answers: z.array(z.object({ agentId: z.string(), answer: z.string().describe('<= 160 chars, first person, in the agent voice'), sentiment: z.number().min(-1).max(1) })),
});

export const reportSchema = z.object({
    verdict: z.string().describe('<= 6 words, e.g. "Likely yes" / "Likely no" / "Too close to call"'),
    confidence: z.number().min(0).max(1),
    markdown: z.string().describe('2-3 short bold-led paragraphs, block quotes of real agent posts (> "..." — Name), no headings'),
});

export const outlookSchema = z.object({
    markdown: z.string().describe('2 short bold-led paragraphs, no headings'),
});

export type RawEntity = z.infer<typeof graphSchema>['entities'][number];

/** One round batch's answer, as validated. */
export type RoundAnswer = z.infer<typeof roundSchema>;
/** A merge answer, as validated. */
export type MergeAnswer = z.infer<typeof mergeSchema>;
