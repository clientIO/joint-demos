import type { ComponentProps } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { isWebUrl } from '@/features/tools/web-tools';
import type { Source } from '@/features/model';

const REMARK_PLUGINS = [remarkGfm];
/** Model output never loads remote images (a tracking pixel would leak the seed). */
const DISALLOWED_ELEMENTS = ['img'];
/** Links in model output open in a new tab and never carry an opener. */
const MARKDOWN_COMPONENTS = {
    a: (props: ComponentProps<'a'> & { readonly node?: unknown }) => {
        const { node, ...anchor } = props;
        void node; // react-markdown's AST node: not a DOM attribute.
        return <a {...anchor} target="_blank" rel="noopener noreferrer nofollow" />;
    },
};

/** Markdown written by a model or read from a page: no raw HTML, no images, links open safely. */
export function SafeMarkdown({ markdown }: { readonly markdown: string }) {
    return (
        <div className="report-md">
            <Markdown remarkPlugins={REMARK_PLUGINS} disallowedElements={DISALLOWED_ELEMENTS} components={MARKDOWN_COMPONENTS} skipHtml>{markdown}</Markdown>
        </div>
    );
}

/** What the tools read, as links. Sources can come from a world file, so only http(s) addresses become links. */
export function SourceList({ sources }: { readonly sources: readonly Source[] }) {
    if (sources.length === 0) return null;
    return (
        <ul className="mt-2 flex flex-col gap-1 text-[12px]">
            {sources.map((source) => (
                <li key={source.url} className="min-w-0 truncate">
                    {isWebUrl(source.url) ? (
                        <a className="text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink" href={source.url} target="_blank" rel="noopener noreferrer nofollow" title={source.url}>{source.title || source.url}</a>
                    ) : <span className="text-muted">{source.title}</span>}
                    <span className="ml-1.5 text-muted">{isWebUrl(source.url) ? new URL(source.url).hostname : ''}</span>
                </li>
            ))}
        </ul>
    );
}
