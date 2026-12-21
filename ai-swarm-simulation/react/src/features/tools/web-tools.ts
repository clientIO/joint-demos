import type { Source } from '@/features/model';
import { isRecord } from '@/features/is';
import { truncate } from './text';
import { messageOf } from '@/features/errors';

/**
 * Free, keyless web tools that work straight from the browser (both endpoints
 * send CORS headers). No AI SDK here: "Add information" uses them with the
 * built-in engine too.
 */

/** Jina Reader turns any public page into markdown and allows browser calls. */
const READER_URL = 'https://r.jina.ai/';
const WIKIPEDIA_API = 'https://en.wikipedia.org/w/api.php';
const MAX_WIKIPEDIA_RESULTS = 3;
const WIKIPEDIA_SENTENCES = 4;
/** Links read from one piece of text, at most. */
const MAX_LINKS = 3;
const TOOL_TIMEOUT_MS = 20_000;

const LINK = /https?:\/\/[^\s<>"'`)\]]+/g;
/** Punctuation that ends a sentence, not a URL. */
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/** A page read through the reader. */
export interface WebPage extends Source {
    readonly text: string;
}


/** True for an absolute http(s) URL: the only kind a tool may open or the UI may link to. */
export function isWebUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
        return false;
    }
}

/** The distinct http(s) links in a text, in order, at most `MAX_LINKS`. */
export function findLinks(text: string): string[] {
    const links: string[] = [];
    for (const match of text.matchAll(LINK)) {
        const link = match[0].replace(TRAILING_PUNCTUATION, '');
        if (isWebUrl(link) && !links.includes(link)) links.push(link);
        if (links.length === MAX_LINKS) break;
    }
    return links;
}

function withTimeout(signal: AbortSignal | undefined): AbortSignal {
    const timeout = AbortSignal.timeout(TOOL_TIMEOUT_MS);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

/**
 * Reads a public web page as markdown through Jina Reader. The page's title
 * comes from the reader's `Title:` header line.
 */
export async function readPage(url: string, signal?: AbortSignal): Promise<WebPage> {
    if (!isWebUrl(url)) throw new Error(`Not a web address: ${url}`);
    const response = await fetch(`${READER_URL}${url}`, { signal: withTimeout(signal) });
    if (!response.ok) throw new Error(`The page reader answered ${response.status}`);
    const raw = await response.text();
    const title = /^Title:\s*(.+)$/m.exec(raw)?.[1]?.trim() || new URL(url).hostname;
    const body = raw.includes('Markdown Content:') ? raw.slice(raw.indexOf('Markdown Content:') + 'Markdown Content:'.length) : raw;
    return { title, url, text: truncate(body.trim()) };
}

/**
 * The text with the pages it links to appended (read through Jina Reader), so
 * "Add information" can take a link instead of pasted text. A link that
 * cannot be read is reported and skipped.
 */
export async function withLinkedPages(text: string, signal: AbortSignal, report: (line: string, isFailure: boolean) => void): Promise<string> {
    const links = findLinks(text);
    if (links.length === 0) return text;
    const pages = await Promise.all(links.map(async(link) => {
        try {
            const page = await readPage(link, signal);
            report(`Read ${page.title} (${new URL(link).hostname})`, false);
            return `\n\nFrom ${page.title} (${link}):\n${page.text}`;
        } catch (error) {
            report(`Could not read ${link}: ${messageOf(error)}`, true);
            return '';
        }
    }));
    return text + pages.join('');
}

/** One Wikipedia article found by a search, with its opening sentences. */
export interface WikipediaArticle extends Source {
    readonly extract: string;
}

/** Searches English Wikipedia and returns the top articles with their opening sentences. */
export async function searchWikipedia(query: string, signal?: AbortSignal): Promise<readonly WikipediaArticle[]> {
    const params = new URLSearchParams({
        action: 'query',
        generator: 'search',
        gsrsearch: query,
        gsrlimit: String(MAX_WIKIPEDIA_RESULTS),
        prop: 'extracts|info',
        exintro: '1',
        explaintext: '1',
        exsentences: String(WIKIPEDIA_SENTENCES),
        inprop: 'url',
        format: 'json',
        origin: '*',
    });
    const response = await fetch(`${WIKIPEDIA_API}?${params}`, { signal: withTimeout(signal) });
    if (!response.ok) throw new Error(`Wikipedia answered ${response.status}`);
    const body: unknown = await response.json();
    const pages = isRecord(body) && isRecord(body.query) && isRecord(body.query.pages) ? Object.values(body.query.pages) : [];
    return pages
        .filter(isRecord)
        .toSorted((a, b) => (typeof a.index === 'number' ? a.index : 0) - (typeof b.index === 'number' ? b.index : 0))
        .flatMap((page) => {
            const { title, fullurl, extract } = page;
            if (typeof title !== 'string' || typeof fullurl !== 'string') return [];
            return [{ title, url: fullurl, extract: typeof extract === 'string' ? extract : '' }];
        });
}
