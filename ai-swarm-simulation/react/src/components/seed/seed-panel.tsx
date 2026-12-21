import type { WorldDelta } from '@/features/engine/types';
import { useAppSelector } from '@/store/store';
import { Composer } from './composer';
import { RunStatus } from './run-status';

export interface SeedPanelProps {
    readonly onRun: () => void;
    readonly onReset: () => void;
    readonly onInject: (headline: string) => void;
    readonly onAskQuestion: (question: string, rounds: number) => void;
    readonly onContinue: (rounds: number) => void;
    readonly onPreviewInformation: (text: string) => Promise<WorldDelta>;
    readonly onApplyInformation: (text: string, delta: WorldDelta) => Promise<void>;
    readonly onRestore: () => void;
    readonly onOpenWorldFile: (file: File) => Promise<void>;
}

/** The left panel: the story composer before a run, the run's status and the ways to keep the world going after. */
export function SeedPanel(props: SeedPanelProps) {
    const isIdle = useAppSelector((state) => state.simulation.phase === 'idle');
    return (
        <aside className="flex h-full w-full flex-col gap-4 overflow-y-auto border-r border-line bg-paper p-4" aria-label="Seed and run controls">
            {isIdle ? <Composer onRun={props.onRun} onRestore={props.onRestore} onOpenWorldFile={props.onOpenWorldFile} /> : <RunStatus {...props} />}
        </aside>
    );
}
