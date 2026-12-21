import { useState } from 'react';

interface RangeFieldProps {
    readonly id: string;
    readonly label: string;
    readonly hint: string;
    /** The slider's span: the comfortable range. */
    readonly min: number;
    readonly max: number;
    readonly step?: number;
    readonly value: number;
    readonly onChange: (value: number) => void;
}

/**
 * A slider for the usual range; double-click the row (or click the number) to
 * type any value at all (no upper limit). Enter or leaving the field keeps it, Escape cancels.
 */
export function RangeField({ id, label, hint, min, max, step = 1, value, onChange }: RangeFieldProps) {
    const [draft, setDraft] = useState<string | null>(null);
    const startEditing = () => setDraft(String(value));
    const commit = () => {
        const typed = Math.round(Number(draft));
        if (draft !== null && draft.trim() !== '' && Number.isFinite(typed)) onChange(Math.max(min, typed));
        setDraft(null);
    };
    return (
        <div className="flex min-h-11 items-center gap-3 lg:min-h-0" title={`${hint} Double-click to type any value.`} onDoubleClick={startEditing}>
            <label htmlFor={id} className="w-28 shrink-0 text-[11.5px] font-medium text-muted">{label}</label>
            {/* A typed value past the slider pins the thumb to its end instead of clamping the value. */}
            <input id={id} name={id} type="range" min={min} max={Math.max(max, value)} step={step} value={value} className="min-w-0 flex-1 accent-(--accent)" onChange={(event) => onChange(Number(event.target.value))} />
            {draft === null ? (
                <button type="button" aria-label={`${label}: ${value}. Type an exact value`} className="pressable h-7 w-14 shrink-0 rounded-md px-1.5 text-right text-[13px] tabular-nums hover:bg-surface-2" onClick={startEditing}>
                    {value}
                </button>
            ) : (
                <input
                    autoFocus
                    type="number"
                    inputMode="numeric"
                    aria-label={`${label}, ${min} or more`}
                    min={min}
                    value={draft}
                    className="h-7 w-14 shrink-0 appearance-none rounded-md border border-line-strong bg-surface px-1.5 text-right text-[13px] tabular-nums text-ink outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none [-moz-appearance:textfield]"
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={commit}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') commit();
                        if (event.key === 'Escape') setDraft(null);
                    }}
                />
            )}
        </div>
    );
}
