import type { Source } from '@/features/model';

/** "Title: … / URL: …" pairs in search results become sources. */
export function sourcesIn(text: string): Source[] {
    const sources: Source[] = [];
    const pattern = /Title:\s*(.+)\s*\nURL:\s*(\S+)/g;
    for (const match of text.matchAll(pattern)) sources.push({ title: match[1].trim(), url: match[2].trim() });
    return sources;
}

/** Characters that may follow a complete url inside a longer one (a parent page is not a cut-off copy). */
const URL_BOUNDARY = /^[/?#]/;

/**
 * Distinct sources (by url), in the order they were read. A url that stops
 * mid-word inside another one is a copy cut short by truncated tool output,
 * so it goes too; a parent page (followed by "/", "?" or "#") stays.
 */
export function distinctSources(sources: readonly Source[]): Source[] {
    const seen = new Set<string>();
    const isCutShort = (url: string) => sources.some((other) => other.url.length > url.length && other.url.startsWith(url) && !URL_BOUNDARY.test(other.url.slice(url.length)));
    return sources.filter((source) => {
        if (seen.has(source.url) || isCutShort(source.url)) return false;
        seen.add(source.url);
        return true;
    });
}
