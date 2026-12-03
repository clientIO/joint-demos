import { Maximize2, Map, Minus, Plus, Shrink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface CanvasControlsProps {
  readonly zoomPercent: number;
  readonly showMinimap: boolean;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onFitView: () => void;
  readonly onAutoFitZones: () => void;
  readonly onToggleMinimap: () => void;
}

export function CanvasControls({
    zoomPercent,
    showMinimap,
    onZoomIn,
    onZoomOut,
    onFitView,
    onAutoFitZones,
    onToggleMinimap,
}: CanvasControlsProps) {
    return (
        <div
            className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-[var(--ct-radius-md)] border border-[var(--ct-border)] bg-[var(--ct-surface)] p-1 shadow-[var(--ct-shadow-md)]"
            role="toolbar"
            aria-label="Canvas navigation controls"
        >
            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" onClick={onZoomOut} aria-label="Zoom out">
                        <Minus className="h-3.5 w-3.5" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>Zoom out</TooltipContent>
            </Tooltip>

            <span className="min-w-[44px] text-center font-[family-name:var(--ct-font-mono)] text-[11.5px] font-medium text-[var(--ct-ink-secondary)] select-none">
                {zoomPercent}%
            </span>

            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" onClick={onZoomIn} aria-label="Zoom in">
                        <Plus className="h-3.5 w-3.5" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>Zoom in</TooltipContent>
            </Tooltip>

            <div className="mx-0.5 h-4 w-px bg-[var(--ct-border)]" />

            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" onClick={onFitView} aria-label="Fit diagram to screen">
                        <Maximize2 className="h-3.5 w-3.5" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>Fit to screen (0)</TooltipContent>
            </Tooltip>

            <Tooltip>
                <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" onClick={onAutoFitZones} aria-label="Auto-fit all cloud zones">
                        <Shrink className="h-3.5 w-3.5" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>Auto-fit all zones</TooltipContent>
            </Tooltip>

            <Tooltip>
                <TooltipTrigger asChild>
                    <Button
                        variant={showMinimap ? 'primary' : 'ghost'}
                        size="icon"
                        onClick={onToggleMinimap}
                        aria-label={showMinimap ? 'Hide minimap' : 'Show minimap'}
                        aria-pressed={showMinimap}
                    >
                        <Map className="h-3.5 w-3.5" />
                    </Button>
                </TooltipTrigger>
                <TooltipContent>{showMinimap ? 'Hide minimap' : 'Show minimap'}</TooltipContent>
            </Tooltip>
        </div>
    );
}
