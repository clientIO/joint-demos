import { generateText, stepCountIs } from 'ai';
import type { NamedModel } from '@/features/llm/provider';
import { INPUT_LIMITS } from '@/features/llm/models';
import { distinctSources } from '@/features/tools/sources';
import type { ToolKit } from '@/features/tools/swarm-tools';
import { findLinks } from '@/features/tools/web-tools';
import { MAX_RETRIES, refusedForcedTool, withFallback, type Pace } from './model-calls';
import type { EngineEvents, SimulationEngine } from './types';

/** Model steps a research call may take: each step can call several tools at once. */
const MAX_RESEARCH_STEPS = 8;

/** Researching chains several tool calls: it gets longer than one answer. */
const RESEARCH_TIMEOUT_MS = 150_000;

/** The brief joins the story in every later prompt: keep it short. */
const MAX_BRIEF_LENGTH = 2400;

/** Research reports facts: as little invention as the model allows. */
const RESEARCH_TEMPERATURE = 0.2;

const RESEARCH_SYSTEM = 'You research the real world behind a story before a social simulation of it. '
    + 'Use the tools: open the links in the story, search for the key people, organisations, places and events, and check the latest news that bears on the question. '
    + 'Use every other tool you are given whose description fits the story too (for example the repository tools for a GitHub project). '
    + 'Make several tool calls in one step when they are independent. '
    + 'Then write a research brief: 4 to 8 markdown bullets of concrete, verified facts that matter for the question, each ending with its source as a short markdown link like [tfl.gov.uk](https://…). '
    + 'Never invent facts. '
    + 'If the story is fictional and nothing real matches, answer only: Nothing found.';

/**
 * Models stick to web search when left alone; servers the user added for this
 * run are named, with a request to try each one that can say anything.
 */
function userServerNote(toolKit: ToolKit): string {
    if (toolKit.userServers.length === 0) return '';
    return `\nThe user added these tool servers for this run: call at least one tool of each server that can say anything about the story or the question.\n${toolKit.userServers.map((server) => `- ${server}`).join('\n')}`;
}

/**
 * The research step: a researcher agent uses the enabled tools to look up the
 * real world behind the story, then writes a short brief with its sources.
 */
export function createResearch(models: readonly NamedModel[], events: EngineEvents, pace: Pace, createToolKit: () => ToolKit): NonNullable<SimulationEngine['research']> {
    return async(seed, question, signal) => {
        const toolKit = createToolKit();
        const links = findLinks(seed);
        const research = (model: NamedModel['model'], callSignal: AbortSignal, mustUseTools: boolean) => generateText({
            model,
            system: RESEARCH_SYSTEM,
            prompt: `Story:\n"""${seed.slice(0, INPUT_LIMITS.seed)}"""\n\nQuestion the simulation must answer: ${question}\n\nTools: ${toolKit.summary}.${userServerNote(toolKit)}${links.length ? `\nLinks in the story: ${links.join(', ')}` : ''}\n\nResearch the real world behind this story, then write the brief.`,
            tools: toolKit.tools,
            // Left to itself a model often "researches" from the story alone, so the first step must call a tool;
            // a keen one keeps searching until the step budget runs out, so the last step must write the brief.
            prepareStep: ({ stepNumber }) => {
                if (stepNumber === MAX_RESEARCH_STEPS - 1) return { toolChoice: 'none' };
                return mustUseTools && stepNumber === 0 ? { toolChoice: 'required' } : {};
            },
            stopWhen: stepCountIs(MAX_RESEARCH_STEPS),
            abortSignal: callSignal,
            maxRetries: MAX_RETRIES,
            temperature: RESEARCH_TEMPERATURE,
        });
        const { text } = await withFallback(models, signal, events, 'Researching', async(model, callSignal) => {
            try {
                return await research(model, callSignal, true);
            } catch (error) {
                // A model may refuse a forced tool call (400, e.g. Claude with thinking) or ignore it: ask again, tools optional.
                if (callSignal.aborted || !refusedForcedTool(error)) throw error;
                return research(model, callSignal, false);
            }
        }, pace, RESEARCH_TIMEOUT_MS);
        const brief = text.trim().slice(0, MAX_BRIEF_LENGTH);
        const sources = distinctSources(toolKit.sources);
        if (!brief || /^nothing (useful )?found/i.test(brief)) return sources.length ? { brief: brief || 'No usable facts found.', sources } : null;
        return { brief, sources };
    };
}
