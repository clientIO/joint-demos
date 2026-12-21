import { afterEach, describe, expect, it, vi } from 'vitest';
import { truncate } from './text';
import { findLinks, readPage, searchWikipedia, withLinkedPages } from './web-tools';

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('findLinks', () => {
    it('finds distinct http(s) links, drops trailing punctuation and stops at three', () => {
        const text = 'See https://a.example/x, then (https://b.example/y). Again https://a.example/x and https://c.example and https://d.example ftp://e.example';
        expect(findLinks(text)).toEqual(['https://a.example/x', 'https://b.example/y', 'https://c.example']);
    });
});

describe('truncate', () => {
    it('says where it cut', () => {
        expect(truncate('abcdef', 3)).toBe('abc\n[…cut at 3 characters]');
        expect(truncate('abc', 3)).toBe('abc');
    });
});

describe('readPage', () => {
    it('reads the title and the markdown body from the reader', async() => {
        const fetchMock = vi.fn(() => Promise.resolve(new Response('Title: London congestion charge\n\nURL Source: https://en.wikipedia.org/x\n\nMarkdown Content:\nThe charge is £18.')));
        vi.stubGlobal('fetch', fetchMock);
        const page = await readPage('https://en.wikipedia.org/x');
        expect(page).toEqual({ title: 'London congestion charge', url: 'https://en.wikipedia.org/x', text: 'The charge is £18.' });
        expect(fetchMock.mock.calls[0]).toEqual(['https://r.jina.ai/https://en.wikipedia.org/x', expect.anything()]);
    });

    it('refuses anything but a web address', async() => {
        await expect(readPage('javascript:alert(1)')).rejects.toThrow(/Not a web address/);
    });
});

describe('searchWikipedia', () => {
    it('returns articles in search order with their opening text', async() => {
        const body = { query: { pages: {
            '2': { index: 2, title: 'Congestion pricing', fullurl: 'https://en.wikipedia.org/wiki/Congestion_pricing', extract: 'Pricing roads.' },
            '1': { index: 1, title: 'London congestion charge', fullurl: 'https://en.wikipedia.org/wiki/London_congestion_charge', extract: 'A fee.' },
        }}};
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json(body))));
        const articles = await searchWikipedia('congestion charge');
        expect(articles.map((article) => article.title)).toEqual(['London congestion charge', 'Congestion pricing']);
    });
});

describe('withLinkedPages', () => {
    it('appends readable pages and reports the ones that fail', async() => {
        vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(String(input).includes('good')
            ? new Response('Title: Good page\n\nMarkdown Content:\nFacts.')
            : new Response('nope', { status: 451 }))));
        const report = vi.fn();
        const text = await withLinkedPages('Read https://good.example and https://bad.example', new AbortController().signal, report);
        expect(text).toContain('From Good page (https://good.example):\nFacts.');
        expect(text).not.toContain('bad.example):');
        expect(report).toHaveBeenCalledWith(expect.stringContaining('Could not read https://bad.example'), true);
    });
});
