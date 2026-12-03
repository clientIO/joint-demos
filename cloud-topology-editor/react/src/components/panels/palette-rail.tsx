import {
    Activity,
    Box,
    Cpu,
    Database,
    Globe,
    HardDrive,
    Layers,
    Network,
    Plus,
    Server,
    Shield,
    Workflow,
    Zap,
} from 'lucide-react';
import { SERVICE_CATALOG, ZONE_CATALOG, ZONE_STYLE_TOKENS } from '@/data/catalog';
import type { ServiceKind, ZoneKind } from '@/types/topology';

const SERVICE_ICONS: Readonly<Record<ServiceKind, typeof Server>> = {
    cdn: Globe,
    firewall: Shield,
    gateway: Network,
    'load-balancer': Layers,
    compute: Server,
    worker: Cpu,
    queue: Workflow,
    database: Database,
    cache: Zap,
    storage: HardDrive,
    monitor: Activity,
};

interface PaletteRailProps {
  readonly onAddZone: (zoneKind: ZoneKind) => void;
  readonly onAddService: (serviceKind: ServiceKind) => void;
}

export function PaletteRail({ onAddZone, onAddService }: PaletteRailProps) {
    const handleDragStart = (event: React.DragEvent<HTMLButtonElement>, payload: string) => {
        event.dataTransfer.setData('application/x-ct-catalog', payload);
        event.dataTransfer.effectAllowed = 'copy';
    };

    return (
        <aside
            className="z-20 flex w-[236px] shrink-0 flex-col border-r border-[var(--ct-border)] bg-[var(--ct-surface)]"
            aria-label="Component palette"
        >
            <div className="border-b border-[var(--ct-border)] px-3.5 py-2.5">
                <h2 className="text-[12.5px] font-semibold text-[var(--ct-ink)]">Components</h2>
                <p className="mt-0.5 text-[11px] text-[var(--ct-ink-muted)]">
          Click or drag onto canvas. Drop services inside zones to nest.
                </p>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
                {/* Cloud Zones */}
                <section>
                    <div className="mb-1.5 flex items-center justify-between px-1">
                        <span className="text-[11.5px] font-semibold text-[var(--ct-ink-secondary)]">
              Cloud zones
                        </span>
                        <Box className="h-3.5 w-3.5 text-[var(--ct-ink-muted)]" />
                    </div>
                    <div className="space-y-1">
                        {ZONE_CATALOG.map((item) => {
                            const tokens = ZONE_STYLE_TOKENS[item.zoneKind];
                            return (
                                <button
                                    key={item.zoneKind}
                                    type="button"
                                    draggable
                                    onDragStart={(e) => handleDragStart(e, `zone:${item.zoneKind}`)}
                                    onClick={() => onAddZone(item.zoneKind)}
                                    className="group flex w-full items-center justify-between rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface)] px-2.5 py-2 text-left transition-[border-color,background-color] duration-150 hover:border-[var(--ct-border-strong)] hover:bg-[var(--ct-surface-subtle)] cursor-grab active:cursor-grabbing"
                                >
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span
                                            className="h-3 w-3 shrink-0 rounded-[3px] border-[1.5px]"
                                            style={{
                                                borderColor: tokens.stroke,
                                                backgroundColor: tokens.header,
                                            }}
                                        />
                                        <div className="min-w-0">
                                            <div className="truncate text-[12.5px] font-medium text-[var(--ct-ink)]">
                                                {item.label}
                                            </div>
                                            <div className="font-[family-name:var(--ct-font-mono)] text-[10px] text-[var(--ct-ink-muted)]">
                                                {item.defaultCidr}
                                            </div>
                                        </div>
                                    </div>
                                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--ct-ink-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                                </button>
                            );
                        })}
                    </div>
                </section>

                {/* Cloud Services */}
                <section>
                    <div className="mb-1.5 flex items-center justify-between px-1">
                        <span className="text-[11.5px] font-semibold text-[var(--ct-ink-secondary)]">
              Cloud services
                        </span>
                        <Server className="h-3.5 w-3.5 text-[var(--ct-ink-muted)]" />
                    </div>
                    <div className="grid grid-cols-1 gap-1">
                        {SERVICE_CATALOG.map((item) => {
                            const Icon = SERVICE_ICONS[item.serviceKind];
                            return (
                                <button
                                    key={item.serviceKind}
                                    type="button"
                                    draggable
                                    onDragStart={(e) => handleDragStart(e, `service:${item.serviceKind}`)}
                                    onClick={() => onAddService(item.serviceKind)}
                                    className="group flex w-full items-center justify-between rounded-[var(--ct-radius-sm)] border border-transparent px-2.5 py-1.5 text-left transition-[background-color,border-color] duration-150 hover:border-[var(--ct-border)] hover:bg-[var(--ct-surface-subtle)] cursor-grab active:cursor-grabbing"
                                >
                                    <div className="flex min-w-0 items-center gap-2">
                                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] bg-[var(--ct-accent-soft)] text-[var(--ct-accent)]">
                                            <Icon className="h-3.5 w-3.5" />
                                        </div>
                                        <div className="min-w-0">
                                            <div className="truncate text-[12.5px] font-medium text-[var(--ct-ink)]">
                                                {item.label}
                                            </div>
                                            <div className="truncate text-[10.5px] text-[var(--ct-ink-muted)]">
                                                {item.defaultRuntime}
                                            </div>
                                        </div>
                                    </div>
                                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--ct-ink-muted)] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                                </button>
                            );
                        })}
                    </div>
                </section>
            </div>
        </aside>
    );
}
