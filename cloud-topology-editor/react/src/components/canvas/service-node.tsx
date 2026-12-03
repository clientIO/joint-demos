import { HTMLBox, useCellId } from '@joint/react';
import {
    Activity,
    Cpu,
    Database,
    Globe,
    HardDrive,
    Layers,
    Network,
    Server,
    Shield,
    Workflow,
    Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { HealthStatus, ServiceKind, ServiceNodeData } from '@/types/topology';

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

const STATUS_LABELS: Readonly<Record<HealthStatus, { readonly text: string; readonly color: string }>> = {
    healthy: { text: 'Healthy', color: 'var(--ct-status-healthy)' },
    scaling: { text: 'Scaling', color: 'var(--ct-status-scaling)' },
    degraded: { text: 'Degraded', color: 'var(--ct-status-degraded)' },
};

interface ServiceNodeProps {
  readonly data: ServiceNodeData;
  readonly selectedCellId: string | null;
}

export function ServiceNode({ data, selectedCellId }: ServiceNodeProps) {
    const cellId = useCellId();
    const isSelected = String(cellId) === selectedCellId;
    const Icon = SERVICE_ICONS[data.serviceKind] ?? Server;
    const statusInfo = STATUS_LABELS[data.status] ?? STATUS_LABELS.healthy;

    return (
        <HTMLBox
            useModelGeometry
            className={cn(
                'box-border flex h-full w-full flex-col justify-between rounded-[var(--ct-radius-md)] border bg-[var(--ct-surface)] px-3 py-2.5 text-left shadow-[var(--ct-shadow-sm)] select-none transition-[border-color,box-shadow] duration-150',
                isSelected
                    ? 'border-[var(--ct-accent)] ring-2 ring-[var(--ct-accent-soft)]'
                    : 'border-[var(--ct-border)] hover:border-[var(--ct-border-strong)]'
            )}
        >
            <div className="flex w-full items-start justify-between gap-2 pb-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--ct-radius-sm)] bg-[var(--ct-accent-soft)] text-[var(--ct-accent)]">
                        <Icon className="h-3.5 w-3.5" strokeWidth={2} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-semibold leading-tight text-[var(--ct-ink)]">
                            {data.title}
                        </div>
                        <div className="mt-1 truncate text-[11px] leading-tight text-[var(--ct-ink-muted)]">
                            {data.runtime}
                        </div>
                    </div>
                </div>

                <span
                    className="shrink-0 rounded px-1.5 py-0.5 font-[family-name:var(--ct-font-mono)] text-[10px] font-medium bg-[var(--ct-surface-subtle)] text-[var(--ct-ink-secondary)]"
                    title={`${data.replicas} replicas`}
                >
                    {data.replicas}x
                </span>
            </div>

            <div className="flex w-full items-center justify-between gap-3 border-t border-[var(--ct-border)] pt-2 text-[10.5px]">
                <span className="truncate font-[family-name:var(--ct-font-mono)] text-[var(--ct-ink-muted)]">
                    {data.tier}
                </span>
                <span className="shrink-0 font-semibold" style={{ color: statusInfo.color }}>
                    {statusInfo.text}
                </span>
            </div>
        </HTMLBox>
    );
}
