import { useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useCells, useSelection, type CellId } from '@joint/react-plus';
import { ENTITY_KINDS, KIND_LABEL, stanceBucket, type SwarmCell } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { useAppSelector } from '@/store/store';
import { useAgentOf } from '@/hooks/use-agent-of';
import { plural } from '@/features/plural';
import { EntityDetails } from './entity-details';

const STANCE_CHIP = {
    for: { label: 'For', className: 'text-stance-for' },
    against: { label: 'Against', className: 'text-stance-against' },
    neutral: { label: 'Undecided', className: 'text-muted' },
} as const;

function selectedEntityIds(cells: readonly SwarmCell[]): readonly CellId[] {
    return cells.flatMap((cell) => (cell.type === 'element' && cell.id !== undefined ? [cell.id] : []));
}

/** "180 people · 7 organisations": a string, so the header re-renders only when the mix changes. */
function kindBreakdown(cells: readonly SwarmCell[]): string {
    const counts = new Map<string, number>();
    for (const cell of cells) if (cell.type === 'element') counts.set(cell.data.kind, (counts.get(cell.data.kind) ?? 0) + 1);
    return ENTITY_KINDS.flatMap((kind) => {
        const count = counts.get(kind);
        return count ? [`${count} ${KIND_LABEL[kind].toLowerCase()}`] : [];
    }).join(' · ');
}

interface SelectionRowProps {
    readonly entityId: CellId;
    readonly onOpenDossier: (entityId: CellId) => void;
}

/** One selected entity: a summary line that opens into the same details the single dossier shows. */
function SelectionRow({ entityId, onOpenDossier }: SelectionRowProps) {
    const data = useAppSelector((state) => {
        const cell = cellsSelectors.selectById(state.cells, entityId);
        return cell?.type === 'element' ? cell.data : undefined;
    });
    const agent = useAgentOf(entityId);
    // Details render only while the row is open: a selection can hold thousands of nodes.
    const [isOpen, setIsOpen] = useState(false);
    if (!data) return null;
    const stance = agent ? STANCE_CHIP[stanceBucket(agent.stance)] : null;
    return (
        <li className="border-b border-line [contain-intrinsic-size:auto_52px] [content-visibility:auto] last:border-b-0">
            <details className="group" onToggle={(event) => setIsOpen(event.currentTarget.open)}>
                <summary className="pressable flex min-h-11 cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
                    <ChevronRight className="size-3.5 shrink-0 text-muted transition-transform duration-200 ease-out group-open:rotate-90" aria-hidden="true" />
                    <span className="size-2 shrink-0 rounded-full" style={{ background: `var(--kind-${data.kind})` }} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium">{data.name}</span>
                        <span className="block truncate text-[11.5px] text-muted">{agent?.role ?? data.kind}</span>
                    </span>
                    {stance ? <span className={`shrink-0 text-[11.5px] font-medium tabular-nums ${stance.className}`}>{stance.label}</span> : null}
                </summary>
                {isOpen ? (
                    <div className="animate-rise px-4 pb-4 pl-10">
                        <EntityDetails entityId={entityId} />
                        <button type="button" className="pressable mt-3 h-9 rounded-full border border-line px-3.5 text-[12.5px] font-medium hover:border-line-strong" onClick={() => onOpenDossier(entityId)}>
                            {agent ? 'Open dossier and interview' : 'Open dossier'}
                        </button>
                    </div>
                ) : null}
            </details>
        </li>
    );
}

/** The right panel for a multi-selection (a legend group, a region): every selected node, each opening into its details. */
export function SelectionList() {
    const { collection, selectCells } = useSelection();
    const ids = useCells<SwarmCell, readonly CellId[]>(collection, selectedEntityIds);
    const breakdown = useCells<SwarmCell, string>(collection, kindBreakdown);
    return (
        <div className="animate-rise flex min-h-0 flex-1 flex-col">
            <div className="flex items-start gap-2 px-3 pt-3 pb-3">
                <button type="button" className="pressable grid size-11 shrink-0 place-items-center rounded-full text-ink-2 lg:size-8 hover:bg-surface-2" onClick={() => selectCells([])} aria-label="Clear the selection"><ArrowLeft className="size-4" /></button>
                <div className="min-w-0 pt-0.5 lg:pt-0">
                    <h2 className="text-[17px] leading-tight font-semibold tracking-[-0.01em]">{plural(ids.length, 'node')} selected</h2>
                    <p className="mt-0.5 text-[12px] text-muted">{breakdown}</p>
                </div>
            </div>
            <ul className="min-h-0 flex-1 overflow-y-auto border-t border-line pb-6" aria-label="Selected nodes">
                {ids.map((id) => <SelectionRow key={id} entityId={id} onOpenDossier={(entityId) => selectCells([entityId])} />)}
            </ul>
        </div>
    );
}
