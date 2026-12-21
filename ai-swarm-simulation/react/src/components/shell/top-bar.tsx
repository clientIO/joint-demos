import { PanelLeft, PanelRight, Square } from 'lucide-react';
import { JointJSMark } from '@/components/brand/jointjs-mark';
import { isRunningPhase, type SimulationPhase } from '@/features/model';
import type { Theme } from '@/hooks/use-theme';
import { useAppSelector } from '@/store/store';
import { EngineMenu } from './engine-menu';
import { ThemeToggle } from './theme-toggle';

const STEPS: readonly { readonly label: string; readonly phases: readonly SimulationPhase[] }[] = [
    { label: 'Story', phases: ['idle'] },
    { label: 'World', phases: ['researching', 'extracting'] },
    { label: 'Cast', phases: ['casting'] },
    { label: 'Simulate', phases: ['simulating'] },
    { label: 'Forecast', phases: ['reporting', 'done'] },
];

function stepIndex(phase: SimulationPhase, hasRounds: boolean): number {
    if (phase === 'error') return 0;
    // A stopped run keeps the step it reached instead of snapping back to the start.
    if (phase === 'stopped') return hasRounds ? 3 : 1;
    return STEPS.findIndex((step) => step.phases.includes(phase));
}

function PhaseStepper() {
    const phase = useAppSelector((state) => state.simulation.phase);
    const status = useAppSelector((state) => state.simulation.status);
    const hasRounds = useAppSelector((state) => state.simulation.currentRound > 0);
    const current = stepIndex(phase, hasRounds);
    return (
        <div className="flex min-w-0 items-center gap-3">
            <ol className="hidden items-center gap-1 lg:flex" aria-label="Simulation steps">
                {STEPS.map((step, index) => {
                    const state = index < current ? 'done' : index === current ? 'current' : 'next';
                    return (
                        <li key={step.label} className="flex items-center gap-1" aria-current={state === 'current' ? 'step' : undefined}>
                            <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors duration-200 ${state === 'current' ? 'bg-ink text-paper' : state === 'done' ? 'text-ink-2' : 'text-muted'}`}>{step.label}</span>
                            {index < STEPS.length - 1 ? <span className={`h-px w-4 ${index < current ? 'bg-ink-2' : 'bg-line'}`} aria-hidden="true" /> : null}
                        </li>
                    );
                })}
            </ol>
            <p className="flex w-44 min-w-0 shrink-0 items-center gap-2 text-[12.5px] tabular-nums text-muted max-lg:w-36" aria-live="polite">
                {isRunningPhase(phase) ? <span className="relative flex size-2 shrink-0" aria-hidden="true"><span className="absolute inset-0 animate-ping rounded-full bg-accent opacity-60" /><span className="relative size-2 rounded-full bg-accent" /></span> : null}
                <span className="truncate">{status}</span>
            </p>
        </div>
    );
}

interface TopBarProps {
    readonly theme: Theme;
    readonly onToggleTheme: () => void;
    readonly onStop: () => void;
    readonly isSeedOpen: boolean;
    readonly isPanelOpen: boolean;
    readonly onToggleSeed: () => void;
    readonly onTogglePanel: () => void;
}

/** The header: brand, the run's steps and status, Stop, the engine menu, the theme toggle and (on phones) the drawer buttons. */
export function TopBar({ theme, onToggleTheme, onStop, isSeedOpen, isPanelOpen, onToggleSeed, onTogglePanel }: TopBarProps) {
    const isRunning = useAppSelector((state) => isRunningPhase(state.simulation.phase));
    const status = useAppSelector((state) => state.simulation.status);
    const iconButton = 'pressable grid size-11 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink lg:size-9';
    return (
        <header className="shrink-0 border-b border-line bg-surface">
            <h1 className="sr-only">Foresight: AI swarm simulation</h1>
            {/* Three columns: the steps stay centred whatever the status text says. */}
            <div className="flex h-[52px] items-center gap-2 px-3 sm:grid sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3">
                <a className="flex min-w-0 items-center gap-2.5 justify-self-start" href="https://www.jointjs.com/jointjs-plus" target="_blank" rel="noreferrer" title="Built with JointJS+">
                    <JointJSMark className="h-[18px] w-auto shrink-0 text-accent" />
                    <span className="text-[15px] font-semibold tracking-[-0.01em]">Foresight</span>
                    <span className="hidden rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted md:inline">AI swarm simulation</span>
                </a>
                <div className="hidden min-w-0 justify-center sm:flex">
                    <PhaseStepper />
                </div>
                <div className="ml-auto flex min-w-0 items-center gap-1 sm:ml-0 sm:gap-1.5 sm:justify-self-end">
                    {isRunning ? (
                        <button type="button" className="pressable flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-[12.5px] sm:h-9 font-medium text-paper hover:opacity-90" onClick={onStop}>
                            <Square className="size-3 fill-current" aria-hidden="true" /> <span className="max-sm:sr-only">Stop</span>
                        </button>
                    ) : null}
                    <EngineMenu />
                    <ThemeToggle theme={theme} onToggle={onToggleTheme} />
                    <button type="button" className={`${iconButton} lg:hidden`} aria-label={isSeedOpen ? 'Hide story panel' : 'Show story panel'} aria-expanded={isSeedOpen} onClick={onToggleSeed}><PanelLeft className="size-4" /></button>
                    <button type="button" className={`${iconButton} lg:hidden`} aria-label={isPanelOpen ? 'Hide output panel' : 'Show output panel'} aria-expanded={isPanelOpen} onClick={onTogglePanel}><PanelRight className="size-4" /></button>
                </div>
            </div>
            {/* The phone's status line keeps its height when empty: no layout shift when a run starts. */}
            <p className="truncate px-3 pb-2 text-[12px] leading-4 text-muted sm:hidden">{status || '\u00a0'}</p>
        </header>
    );
}
