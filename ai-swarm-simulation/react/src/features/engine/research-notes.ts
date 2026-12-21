import type { Research } from '@/features/model';

/**
 * The research brief as a prompt block, the one way every step quotes it: the
 * world map and cast read it with the story, the forecast reads it with the feed.
 */
export function researchNotes(research: Research | null | undefined): string {
    return research ? `\n\nResearch notes (real-world facts found online before the run):\n${research.brief}` : '';
}
