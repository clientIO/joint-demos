import { useState } from 'react';
import { useSelection } from '@joint/react-plus';
import { ChevronDown, Download, FileJson, MessageCircle } from 'lucide-react';
import { downloadForecast, downloadWorld } from '@/features/export';
import { STANCE_COLOR, isRunningPhase, stanceBucket, verdictDirection, type Forecast } from '@/features/model';
import { cellsSelectors } from '@/store/cells-slice';
import { store, useAppSelector } from '@/store/store';
import { SafeMarkdown, SourceList } from './safe-markdown';
import { plural } from '@/features/plural';

/** The small outlined pill of the forecast's actions (interview an agent, download, save). */
const PILL_BUTTON = 'pressable flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 font-medium hover:border-line-strong';

/** How many agents the forecast offers to interview next. */
const INTERVIEW_SUGGESTIONS = 4;

/**
 * The step people miss: after the forecast, the agents who carried it are one
 * tap away. Selecting one opens its dossier, where the interview lives.
 */
function AskTheAgents() {
    const agents = useAppSelector((state) => state.simulation.agents);
    const { selectCells } = useSelection();
    const loudest = agents.toSorted((a, b) => b.influence - a.influence).slice(0, INTERVIEW_SUGGESTIONS);
    if (loudest.length === 0) return null;
    return (
        <section className="mt-5 rounded-lg bg-surface-2 p-3">
            <h3 className="flex items-center gap-1.5 text-[12.5px] font-medium"><MessageCircle className="size-3.5" aria-hidden="true" /> Ask the agents themselves</h3>
            <p className="mt-0.5 text-[12px] text-muted">Why did they move? What would change their mind? Pick one to interview.</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
                {loudest.map((agent) => (
                    <li key={agent.id}>
                        <button type="button" className={`${PILL_BUTTON} text-[12.5px]`} onClick={() => selectCells([agent.entityId])}>
                            <span className="size-1.5 rounded-full" style={{ background: STANCE_COLOR[stanceBucket(agent.stance)] }} aria-hidden="true" />
                            {agent.name}
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** The verdict takes the colour of its direction: for, against, or undecided ink. */
function verdictColor(verdict: string): string {
    const direction = verdictDirection(verdict);
    if (direction === 'yes') return 'var(--stance-for)';
    if (direction === 'no') return 'var(--stance-against)';
    return 'var(--color-ink)';
}

function ConfidenceMeter({ confidence }: { readonly confidence: number }) {
    const percent = Math.round(confidence * 100);
    return (
        <div className="mt-2">
            <div className="mb-1 flex justify-between text-[12px] text-muted"><span>Confidence</span><span className="tabular-nums">{percent}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-3" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Forecast confidence">
                <div className="h-full origin-left rounded-full bg-ink transition-transform duration-700 ease-out" style={{ transform: `scaleX(${confidence})` }} />
            </div>
        </div>
    );
}

/** The question being answered right now, above the forecasts it will join. */
function PendingForecast() {
    const question = useAppSelector((state) => state.simulation.question);
    const status = useAppSelector((state) => state.simulation.status);
    const phase = useAppSelector((state) => state.simulation.phase);
    return (
        <li className="animate-rise rounded-lg border border-dashed border-line-strong p-3" aria-busy="true">
            <p className="text-[11.5px] font-medium text-muted">Asking now</p>
            <h3 className="mt-0.5 text-[14px] leading-snug font-semibold">{question}</h3>
            <p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted">
                <span className="size-1.5 animate-pulse rounded-full bg-accent" aria-hidden="true" />
                {phase === 'reporting' ? 'Reading the whole run and writing the forecast…' : status}
            </p>
        </li>
    );
}

interface ForecastCardProps {
    readonly forecast: Forecast;
    readonly isLatest: boolean;
    readonly isOpen: boolean;
    readonly onToggle: () => void;
}

/** One forecast, titled by the question it answers; the body folds away. */
function ForecastCard({ forecast, isLatest, isOpen, onToggle }: ForecastCardProps) {
    const { report } = forecast;
    const bodyId = `${forecast.id}-body`;
    return (
        <li className="rounded-xl border border-line bg-surface">
            {/* The question is the card's heading, so heading navigation lists every forecast. */}
            <h3>
                <button type="button" className="pressable flex w-full flex-col gap-0.5 px-3 py-2.5 text-left" aria-expanded={isOpen} aria-controls={bodyId} onClick={onToggle}>
                    <span className="flex items-center justify-between gap-2 text-[11.5px] font-medium text-muted">
                        <span>{isLatest ? 'Latest forecast' : 'Earlier forecast'} · rounds {forecast.fromRound}–{forecast.toRound}</span>
                        <ChevronDown className={`size-3.5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </span>
                    <span className="text-[14px] leading-snug font-semibold text-ink">{forecast.question}</span>
                    <span className="mt-1 flex items-baseline gap-2">
                        <span className={`${isOpen ? 'text-[22px]' : 'text-[15px]'} leading-tight font-semibold tracking-[-0.02em]`} style={{ color: verdictColor(report.verdict) }}>{report.verdict}</span>
                        {isOpen ? null : <span className="text-[12px] tabular-nums text-muted">{Math.round(report.confidence * 100)}%</span>}
                    </span>
                </button>
            </h3>
            {isOpen ? (
                <div id={bodyId} className="px-3 pb-3">
                    <ConfidenceMeter confidence={report.confidence} />
                    <div className="mt-4"><SafeMarkdown markdown={report.markdown} /></div>
                    {report.sources?.length ? (
                        <section className="mt-3 border-t border-line pt-2" aria-label="Sources the tools read">
                            <h4 className="text-[11.5px] font-medium text-muted">Grounded in {plural(report.sources.length, 'source')}</h4>
                            <SourceList sources={report.sources} />
                        </section>
                    ) : null}
                </div>
            ) : null}
        </li>
    );
}

/**
 * Every forecast of this world, newest first, each under the question it
 * answers. A question being simulated right now sits on top as a pending card,
 * so asking again never hides what the world already said.
 */
export function ReportPanel() {
    const phase = useAppSelector((state) => state.simulation.phase);
    const forecasts = useAppSelector((state) => state.simulation.forecasts);
    // `undefined` until the reader toggles something: the newest forecast is open by default.
    const [chosenId, setChosenId] = useState<string | null | undefined>(undefined);
    const isRunning = isRunningPhase(phase);
    const openId = chosenId === undefined ? forecasts[0]?.id : chosenId;

    if (forecasts.length === 0 && !isRunning) {
        return <p className="px-4 py-8 text-center text-[13px] leading-relaxed text-muted">The forecast is written after the last round. Every question you ask this world keeps its own forecast here.</p>;
    }
    return (
        <article className="p-3" aria-label="Forecasts">
            <ol className="flex flex-col gap-2">
                {isRunning ? <PendingForecast /> : null}
                {forecasts.map((forecast, index) => (
                    <ForecastCard
                        key={forecast.id}
                        forecast={forecast}
                        isLatest={index === 0}
                        isOpen={openId === forecast.id}
                        onToggle={() => setChosenId(openId === forecast.id ? null : forecast.id)}
                    />
                ))}
            </ol>
            {forecasts.length > 0 ? (
                <div className="px-1">
                    <AskTheAgents />
                    <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" className={`${PILL_BUTTON} text-[12px]`} onClick={() => downloadForecast(store.getState().simulation)}>
                            <Download className="size-3.5" aria-hidden="true" /> Forecasts (.md)
                        </button>
                        <button type="button" className={`${PILL_BUTTON} text-[12px]`} onClick={() => { const state = store.getState(); downloadWorld(state.simulation, cellsSelectors.selectAll(state.cells)); }}>
                            <FileJson className="size-3.5" aria-hidden="true" /> Save world
                        </button>
                    </div>
                </div>
            ) : null}
            <p className="mx-1 mt-4 border-t border-line pt-3 text-[11.5px] leading-relaxed text-muted">A rehearsal by simulated agents, not a prediction or advice. Confidence is the engine’s own estimate.</p>
        </article>
    );
}
