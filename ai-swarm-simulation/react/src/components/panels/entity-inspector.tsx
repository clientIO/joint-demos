import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Send } from 'lucide-react';
import type { CellId } from '@joint/react-plus';
import { INPUT_LIMITS } from '@/features/llm/models';
import type { Agent } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { useAppSelector } from '@/store/store';
import { messageOf } from '@/features/errors';
import { EntityDetails } from './entity-details';
import { useAgentOf } from '@/hooks/use-agent-of';

interface EntityInspectorProps {
    readonly entityId: CellId;
    readonly onBack: () => void;
    readonly onInterview: (agent: Agent, question: string) => Promise<string>;
}

interface Exchange {
    readonly question: string;
    readonly answer: string | null;
    readonly error?: string;
}

/** The dossier of a selected entity: facts, relations, its posts and a live interview. */
export function EntityInspector({ entityId, onBack, onInterview }: EntityInspectorProps) {
    // `data` keeps its reference while the layout only moves the node, so this does not re-render per frame.
    const data = useAppSelector((state) => {
        const cell = cellsSelectors.selectById(state.cells, entityId);
        return cell?.type === 'element' ? cell.data : undefined;
    });
    const agent = useAgentOf(entityId);
    const canInterview = useAppSelector((state) => state.simulation.phase === 'done' || state.simulation.phase === 'simulating');
    const [exchanges, setExchanges] = useState<readonly Exchange[]>([]);
    const [draft, setDraft] = useState('');
    const [isAsking, setIsAsking] = useState(false);
    const threadEndRef = useRef<HTMLDivElement>(null);

    // Keep the newest exchange in view; it lands below the relations and quotes.
    useEffect(() => {
        if (exchanges.length > 0) threadEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }, [exchanges]);

    if (!data) return null;

    const ask = async(event: FormEvent) => {
        event.preventDefault();
        const question = draft.trim();
        if (!agent || !question || isAsking) return;
        setDraft('');
        setIsAsking(true);
        setExchanges((previous) => [...previous, { question, answer: null }]);
        try {
            const answer = await onInterview(agent, question);
            setExchanges((previous) => previous.map((exchange, index) => (index === previous.length - 1 ? { ...exchange, answer } : exchange)));
        } catch (error) {
            const message = messageOf(error);
            setExchanges((previous) => previous.map((exchange, index) => (index === previous.length - 1 ? { ...exchange, answer: '', error: message } : exchange)));
        } finally {
            setIsAsking(false);
        }
    };

    return (
        <div className="animate-rise flex min-h-0 flex-1 flex-col">
            <div className="flex items-center gap-2 px-3 pt-3">
                <button type="button" className="pressable grid size-11 place-items-center rounded-full text-ink-2 lg:size-8 hover:bg-surface-2" onClick={onBack} aria-label="Back to the panel"><ArrowLeft className="size-4" /></button>
                <span className="flex items-center gap-1.5 text-[11.5px] font-medium text-muted"><span className="size-2 rounded-full" style={{ background: `var(--kind-${data.kind})` }} aria-hidden="true" />{data.kind}{data.isAgent ? ' · agent' : ''}</span>
            </div>
            <div className="flex-1 overflow-y-auto px-4 pb-4">
                <h2 className="mt-2 text-[22px] leading-tight font-semibold tracking-[-0.02em]">{data.name}</h2>
                <EntityDetails entityId={entityId} />
                {exchanges.length ? (
                    <ol className="mt-4 flex flex-col gap-3" aria-live="polite">
                        {exchanges.map((exchange, index) => (
                            <li key={`${index}-${exchange.question}`} className="flex flex-col gap-1.5">
                                <p className="self-end rounded-2xl rounded-br-sm bg-ink px-3 py-1.5 text-[13px] text-paper">{exchange.question}</p>
                                {exchange.answer === null ? <p className="text-[12.5px] text-muted">{data.name} is thinking…</p> : exchange.error ? <p role="alert" className="text-[12.5px] text-accent-ink">{exchange.error}</p> : <p className="self-start rounded-2xl rounded-bl-sm bg-surface-2 px-3 py-1.5 text-[13px] leading-snug">{exchange.answer}</p>}
                            </li>
                        ))}
                    </ol>
                ) : null}
                <div ref={threadEndRef} />
            </div>
            {agent && canInterview ? (
                <form className="flex gap-1.5 border-t border-line p-3" onSubmit={ask}>
                    <input className="min-w-0 flex-1 rounded-full border border-line bg-surface px-3.5 py-2 text-[13px] outline-none placeholder:text-muted focus-visible:border-line-strong" placeholder={`Ask ${data.name} anything`} maxLength={INPUT_LIMITS.interview} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={`Interview ${data.name}`} />
                    <button type="submit" className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-ink lg:size-9 text-paper hover:opacity-90 disabled:opacity-40" disabled={!draft.trim() || isAsking} aria-label="Send question"><Send className="size-4" /></button>
                </form>
            ) : null}
        </div>
    );
}
