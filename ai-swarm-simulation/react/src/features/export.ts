import type { SwarmCell } from '@/features/model';
import type { SimulationState } from '@/store/simulation-slice';
import { toSavedWorld } from './persistence';

/** Offers a text file to save; the object URL is released once the click has fired. */
function download(name: string, text: string, type: string): void {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function slug(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 48) || 'foresight';
}

/** Every forecast of the world as one Markdown file, newest first, each under its question. */
export function downloadForecast(simulation: SimulationState): void {
    const { forecasts } = simulation;
    if (forecasts.length === 0) return;
    const body = [
        '# Foresight forecasts',
        '',
        ...forecasts.flatMap((forecast, index) => [
            `## ${index === 0 ? 'Latest' : 'Earlier'}: ${forecast.question}`,
            '',
            `**Verdict.** ${forecast.report.verdict} (confidence ${Math.round(forecast.report.confidence * 100)}%)`,
            `**Rounds.** ${forecast.fromRound} to ${forecast.toRound}`,
            '',
            forecast.report.markdown,
            '',
        ]),
        '---',
        'A rehearsal by simulated agents, not a prediction or advice. Generated with Foresight (JointJS+ demo).',
    ].join('\n');
    download(`forecast-${slug(forecasts[0].question)}.md`, body, 'text/markdown');
}

/**
 * The whole world in the file format the app opens again: story, entities and
 * ties with their positions, the cast with stances, the feed, every forecast
 * and survey. Open it later and keep asking questions of the same world.
 */
export function downloadWorld(simulation: SimulationState, cells: readonly SwarmCell[]): void {
    const body = JSON.stringify(toSavedWorld(simulation, cells), null, 2);
    download(`${slug(simulation.question)}.foresight.json`, body, 'application/json');
}
