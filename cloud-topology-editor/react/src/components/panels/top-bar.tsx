import { Activity, Download, Moon, PanelLeft, PanelRight, RotateCcw, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TOPOLOGY_PRESETS } from '@/data/presets';
import { cn } from '@/lib/utils';
import type { PresetId, RoutingMode } from '@/types/topology';

const ROUTING_OPTIONS: ReadonlyArray<{ readonly id: RoutingMode; readonly label: string }> = [
    { id: 'orthogonal', label: 'Orthogonal' },
    { id: 'manhattan', label: 'Manhattan' },
    { id: 'smooth', label: 'Smooth' },
    { id: 'straight', label: 'Straight' },
];

interface TopBarProps {
  readonly activePreset: PresetId;
  readonly onSelectPreset: (preset: PresetId) => void;
  readonly routingMode: RoutingMode;
  readonly onSelectRouting: (mode: RoutingMode) => void;
  readonly trafficActive: boolean;
  readonly onToggleTraffic: () => void;
  readonly darkMode: boolean;
  readonly onToggleDarkMode: () => void;
  readonly onReset: () => void;
  readonly onExportJson: () => void;
  readonly mobilePaletteOpen: boolean;
  readonly onToggleMobilePalette: () => void;
  readonly mobileInspectorOpen: boolean;
  readonly onToggleMobileInspector: () => void;
}

export function TopBar({
    activePreset,
    onSelectPreset,
    routingMode,
    onSelectRouting,
    trafficActive,
    onToggleTraffic,
    darkMode,
    onToggleDarkMode,
    onReset,
    onExportJson,
    mobilePaletteOpen,
    onToggleMobilePalette,
    mobileInspectorOpen,
    onToggleMobileInspector,
}: TopBarProps) {
    return (
        <header className="z-30 flex h-13 w-full max-w-full shrink-0 items-center justify-between gap-2 border-b border-[var(--ct-border)] bg-[var(--ct-surface)] px-2.5 sm:px-4">
            {/* Left: Mobile Palette Toggle + Brand + Preset selector */}
            <div className="flex min-w-0 flex-1 lg:flex-none items-center gap-2 sm:gap-3">
                <Button
                    variant={mobilePaletteOpen ? 'primary' : 'ghost'}
                    size="icon"
                    onClick={onToggleMobilePalette}
                    className="lg:hidden shrink-0"
                    aria-label="Toggle component palette"
                    aria-pressed={mobilePaletteOpen}
                >
                    <PanelLeft className="h-4 w-4" />
                </Button>

                <div className="flex items-center gap-2 shrink-0">
                    <div className="flex h-7 w-7 items-center justify-center rounded-[var(--ct-radius-sm)] bg-[var(--ct-accent)] text-[var(--ct-accent-ink)]">
                        <svg width="16" height="16" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                            <rect
                                x="5"
                                y="6"
                                width="22"
                                height="20"
                                rx="3.5"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeDasharray="4 2.5"
                            />
                            <rect x="9" y="10.5" width="6" height="5" rx="1.2" fill="currentColor" />
                            <rect x="17" y="16.5" width="6" height="5" rx="1.2" fill="currentColor" />
                        </svg>
                    </div>
                    <div className="hidden sm:block">
                        <h1 className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--ct-ink)] leading-none">
              Cloud Topology
                        </h1>
                        <p className="mt-0.5 hidden xl:block text-[11px] text-[var(--ct-ink-muted)] leading-none">
              @joint/react open source
                        </p>
                    </div>
                </div>

                <div className="hidden sm:block h-5 w-px bg-[var(--ct-border)]" />

                <Select value={activePreset} onValueChange={(v) => onSelectPreset(v as PresetId)}>
                    <SelectTrigger
                        className="min-w-0 flex-1 max-w-[175px] sm:max-w-[216px] truncate"
                        aria-label="Choose architecture preset"
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {TOPOLOGY_PRESETS.map((preset) => (
                            <SelectItem key={preset.id} value={preset.id}>
                                {preset.name}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </div>

            {/* Center: Smart Link Routing Switcher (Desktop >= lg) */}
            <div
                className="hidden lg:flex items-center gap-0.5 rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface-subtle)] p-0.5"
                role="radiogroup"
                aria-label="Link routing mode"
            >
                {ROUTING_OPTIONS.map((option) => {
                    const active = routingMode === option.id;
                    return (
                        <button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => onSelectRouting(option.id)}
                            className={cn(
                                'h-7 rounded-[4px] border px-2.5 text-[12px] font-medium transition-[background-color,color,border-color] duration-150 cursor-pointer select-none',
                                active
                                    ? 'border-[var(--ct-border-strong)] bg-[var(--ct-surface)] text-[var(--ct-ink)] shadow-[var(--ct-shadow-sm)]'
                                    : 'border-transparent text-[var(--ct-ink-muted)] hover:text-[var(--ct-ink)]'
                            )}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>

            {/* Right: Traffic, Export, Reset, Theme, Mobile Inspector Toggle */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant={trafficActive ? 'primary' : 'secondary'}
                            size="sm"
                            onClick={onToggleTraffic}
                            aria-pressed={trafficActive}
                            aria-label="Toggle live traffic flow"
                            className="px-2 sm:px-2.5"
                        >
                            <Activity className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">Traffic</span>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Toggle live traffic flow animation</TooltipContent>
                </Tooltip>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={onExportJson}
                            className="hidden sm:inline-flex"
                        >
                            <Download className="h-3.5 w-3.5" />
                            <span className="hidden xl:inline">Export JSON</span>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Download topology graph JSON</TooltipContent>
                </Tooltip>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={onReset}
                            aria-label="Reset topology"
                            className="hidden sm:inline-flex"
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>Reset current preset</TooltipContent>
                </Tooltip>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={onToggleDarkMode}
                            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                        >
                            {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent>{darkMode ? 'Light mode' : 'Dark mode'}</TooltipContent>
                </Tooltip>

                <Button
                    variant={mobileInspectorOpen ? 'primary' : 'ghost'}
                    size="icon"
                    onClick={onToggleMobileInspector}
                    className="lg:hidden shrink-0"
                    aria-label="Toggle inspector panel"
                    aria-pressed={mobileInspectorOpen}
                >
                    <PanelRight className="h-4 w-4" />
                </Button>
            </div>
        </header>
    );
}
