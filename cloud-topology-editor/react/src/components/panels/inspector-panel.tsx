import { Layers, Link2, Shrink, Trash2, Unlink } from 'lucide-react';
import { useCell, useGraph } from '@joint/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { buildLinkLabel, buildLinkStyle } from '@/data/presets';
import { fitZoneToChildren } from '@/lib/zone-layout';
import {
    isServiceNode,
    isZoneNode,
    type HealthStatus,
    type LinkProtocolStyle,
    type TopologyLinkMeta,
    type TopologyNodeData,
} from '@/types/topology';

interface InspectorPanelProps {
  readonly selectedCellId: string | null;
  readonly onClearSelection: () => void;
}

export function InspectorPanel({ selectedCellId, onClearSelection }: InspectorPanelProps) {
    const { graph } = useGraph();
    const hasSelectedCell = Boolean(selectedCellId && graph.getCell(selectedCellId));

    if (!selectedCellId || !hasSelectedCell) {
        return <EmptyInspector />;
    }

    return (
        <SelectedCellInspector
            selectedCellId={selectedCellId}
            onClearSelection={onClearSelection}
        />
    );
}

function EmptyInspector() {
    const { graph } = useGraph();
    const elements = graph.getElements();
    let zoneCount = 0;
    let serviceCount = 0;
    for (const el of elements) {
        const data = el.prop('data') as TopologyNodeData | undefined;
        if (data && isZoneNode(data)) zoneCount += 1;
        else serviceCount += 1;
    }
    const linkCount = graph.getLinks().length;

    return (
        <aside
            className="z-20 flex w-[264px] shrink-0 flex-col border-l border-[var(--ct-border)] bg-[var(--ct-surface)]"
            aria-label="Topology inspector"
        >
            <div className="border-b border-[var(--ct-border)] px-4 py-3">
                <h2 className="text-[12.5px] font-semibold text-[var(--ct-ink)]">Inspector</h2>
                <p className="mt-0.5 text-[11px] text-[var(--ct-ink-muted)]">
          Select a zone, service, or link to edit its properties.
                </p>
            </div>

            <div className="p-4 space-y-4">
                <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface-subtle)] px-2.5 py-2">
                        <div className="font-[family-name:var(--ct-font-mono)] text-[16px] font-semibold text-[var(--ct-ink)]">
                            {zoneCount}
                        </div>
                        <div className="text-[11px] text-[var(--ct-ink-muted)]">Zones</div>
                    </div>
                    <div className="rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface-subtle)] px-2.5 py-2">
                        <div className="font-[family-name:var(--ct-font-mono)] text-[16px] font-semibold text-[var(--ct-ink)]">
                            {serviceCount}
                        </div>
                        <div className="text-[11px] text-[var(--ct-ink-muted)]">Services</div>
                    </div>
                    <div className="rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface-subtle)] px-2.5 py-2">
                        <div className="font-[family-name:var(--ct-font-mono)] text-[16px] font-semibold text-[var(--ct-ink)]">
                            {linkCount}
                        </div>
                        <div className="text-[11px] text-[var(--ct-ink-muted)]">Routes</div>
                    </div>
                </div>

                <div className="space-y-2.5 border-t border-[var(--ct-border)] pt-3.5 text-[12px] text-[var(--ct-ink-secondary)]">
                    <div className="font-semibold text-[var(--ct-ink)]">Interactions</div>
                    <ul className="space-y-2 text-[11.5px] leading-relaxed text-[var(--ct-ink-muted)]">
                        <li>Drag any service into or out of a subnet to nest and auto-resize zones.</li>
                        <li>Drag from any circular port handle to wire a new connection.</li>
                        <li>Hover a connection to add vertices, drag segments, or remove it.</li>
                        <li>Scroll to zoom toward cursor; drag empty canvas to pan.</li>
                    </ul>
                </div>
            </div>
        </aside>
    );
}

function SelectedCellInspector({
    selectedCellId,
    onClearSelection,
}: {
  readonly selectedCellId: string;
  readonly onClearSelection: () => void;
}) {
    const { graph } = useGraph();
    // Subscribe to this single cell so edits re-render only the inspector.
    useCell(selectedCellId);

    const model = graph.getCell(selectedCellId);
    if (!model) return null;

    const handleDelete = () => {
        graph.startBatch('delete-cell');
        try {
            model.remove();
        } finally {
            graph.stopBatch('delete-cell');
        }
        onClearSelection();
    };

    // Link Inspector
    if (model.isLink()) {
        const meta = (model.prop('data') as TopologyLinkMeta | undefined) ?? {
            protocol: 'HTTPS',
            port: '443',
            lineStyle: 'solid' as LinkProtocolStyle,
        };

        const updateLink = (patch: Partial<TopologyLinkMeta>) => {
            const next: TopologyLinkMeta = { ...meta, ...patch };
            graph.startBatch('update-link');
            try {
                model.prop('data', next);
                const style = buildLinkStyle(next.lineStyle);
                model.attr('line/stroke', style?.color ?? 'var(--ct-link)');
                model.attr('line/strokeWidth', style?.width ?? 1.75);
                model.attr('line/strokeDasharray', style?.dasharray ?? 'none');
                const label = buildLinkLabel(next.protocol, next.port);
                model.label(0, {
                    attrs: {
                        text: { text: label.text },
                    },
                });
            } finally {
                graph.stopBatch('update-link');
            }
        };

        return (
            <aside
                className="z-20 flex w-[264px] shrink-0 flex-col border-l border-[var(--ct-border)] bg-[var(--ct-surface)]"
                aria-label="Link inspector"
            >
                <div className="flex items-center justify-between border-b border-[var(--ct-border)] px-4 py-3">
                    <div className="flex items-center gap-2">
                        <Link2 className="h-4 w-4 text-[var(--ct-accent)]" />
                        <h2 className="text-[12.5px] font-semibold text-[var(--ct-ink)]">Network route</h2>
                    </div>
                    <span className="font-[family-name:var(--ct-font-mono)] text-[10.5px] text-[var(--ct-ink-muted)]">
            Link
                    </span>
                </div>

                <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Protocol</span>
                        <Input
                            value={meta.protocol}
                            onChange={(e) => updateLink({ protocol: e.target.value })}
                            placeholder="HTTPS, gRPC, SQL..."
                        />
                    </label>

                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Port / label</span>
                        <Input
                            value={meta.port}
                            onChange={(e) => updateLink({ port: e.target.value })}
                            placeholder="443, mTLS, 5432..."
                        />
                    </label>

                    <div className="space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Line style</span>
                        <Select
                            value={meta.lineStyle}
                            onValueChange={(v) => updateLink({ lineStyle: v as LinkProtocolStyle })}
                        >
                            <SelectTrigger className="w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="solid">Standard (Solid)</SelectItem>
                                <SelectItem value="encrypted">Encrypted (Accent)</SelectItem>
                                <SelectItem value="dashed">Async / Replication (Dashed)</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <div className="border-t border-[var(--ct-border)] p-3">
                    <Button variant="danger" className="w-full" onClick={handleDelete}>
                        <Trash2 className="h-3.5 w-3.5" />
            Remove route
                    </Button>
                </div>
            </aside>
        );
    }

    // Element Inspector (Zone or Service)
    const data = model.prop('data') as TopologyNodeData | undefined;
    if (!data) return null;

    if (isZoneNode(data)) {
        const updateZoneField = (field: string, value: string | boolean) => {
            graph.startBatch('update-zone');
            try {
                model.prop(`data/${field}`, value);
            } finally {
                graph.stopBatch('update-zone');
            }
        };

        const handleFitThisZone = () => {
            if (!model.isElement()) return;
            graph.startBatch('fit-zone');
            try {
                fitZoneToChildren(model, data.collapsed);
            } finally {
                graph.stopBatch('fit-zone');
            }
        };

        const childCount = model.isElement()
            ? model.getEmbeddedCells({ deep: false }).filter((c) => c.isElement()).length
            : 0;

        return (
            <aside
                className="z-20 flex w-[264px] shrink-0 flex-col border-l border-[var(--ct-border)] bg-[var(--ct-surface)]"
                aria-label="Zone inspector"
            >
                <div className="flex items-center justify-between border-b border-[var(--ct-border)] px-4 py-3">
                    <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-[var(--ct-accent)]" />
                        <h2 className="text-[12.5px] font-semibold text-[var(--ct-ink)]">Cloud zone</h2>
                    </div>
                    <span className="font-[family-name:var(--ct-font-mono)] text-[10.5px] text-[var(--ct-ink-muted)]">
                        {childCount} nested
                    </span>
                </div>

                <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Name</span>
                        <Input
                            value={data.title}
                            onChange={(e) => updateZoneField('title', e.target.value)}
                        />
                    </label>

                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">CIDR block</span>
                        <Input
                            value={data.cidr}
                            onChange={(e) => updateZoneField('cidr', e.target.value)}
                            className="font-[family-name:var(--ct-font-mono)]"
                        />
                    </label>

                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Region / AZ</span>
                        <Input
                            value={data.region}
                            onChange={(e) => updateZoneField('region', e.target.value)}
                            className="font-[family-name:var(--ct-font-mono)]"
                        />
                    </label>

                    <div className="pt-1">
                        <Button variant="secondary" className="w-full" onClick={handleFitThisZone}>
                            <Shrink className="h-3.5 w-3.5" />
              Fit zone to children
                        </Button>
                    </div>
                </div>

                <div className="border-t border-[var(--ct-border)] p-3">
                    <Button variant="danger" className="w-full" onClick={handleDelete}>
                        <Trash2 className="h-3.5 w-3.5" />
            Delete zone
                    </Button>
                </div>
            </aside>
        );
    }

    if (isServiceNode(data)) {
        const parentCell = model.isElement() ? model.getParentCell() : null;
        const parentTitle = parentCell ? String(parentCell.prop('data/title') ?? parentCell.id) : null;

        const updateServiceField = (field: string, value: string | number) => {
            graph.startBatch('update-service');
            try {
                model.prop(`data/${field}`, value);
            } finally {
                graph.stopBatch('update-service');
            }
        };

        const handleUnembed = () => {
            if (!parentCell || !parentCell.isElement() || !model.isElement()) return;
            graph.startBatch('unembed-service');
            try {
                parentCell.unembed(model);
                fitZoneToChildren(parentCell, Boolean(parentCell.prop('data/collapsed')));
            } finally {
                graph.stopBatch('unembed-service');
            }
        };

        return (
            <aside
                className="z-20 flex w-[264px] shrink-0 flex-col border-l border-[var(--ct-border)] bg-[var(--ct-surface)]"
                aria-label="Service inspector"
            >
                <div className="flex items-center justify-between border-b border-[var(--ct-border)] px-4 py-3">
                    <h2 className="text-[12.5px] font-semibold text-[var(--ct-ink)]">Service node</h2>
                    <span className="font-[family-name:var(--ct-font-mono)] text-[10.5px] text-[var(--ct-ink-muted)]">
                        {data.serviceKind}
                    </span>
                </div>

                <div className="flex-1 space-y-3.5 overflow-y-auto p-4">
                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Service name</span>
                        <Input
                            value={data.title}
                            onChange={(e) => updateServiceField('title', e.target.value)}
                        />
                    </label>

                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Runtime</span>
                        <Input
                            value={data.runtime}
                            onChange={(e) => updateServiceField('runtime', e.target.value)}
                        />
                    </label>

                    <label className="block space-y-1">
                        <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Instance tier</span>
                        <Input
                            value={data.tier}
                            onChange={(e) => updateServiceField('tier', e.target.value)}
                            className="font-[family-name:var(--ct-font-mono)]"
                        />
                    </label>

                    <div className="grid grid-cols-2 gap-2.5">
                        <label className="block space-y-1">
                            <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Replicas</span>
                            <Input
                                type="number"
                                min={1}
                                max={99}
                                value={data.replicas}
                                onChange={(e) =>
                                    updateServiceField('replicas', Math.max(1, Number(e.target.value) || 1))
                                }
                                className="font-[family-name:var(--ct-font-mono)]"
                            />
                        </label>

                        <div className="space-y-1">
                            <span className="text-[11.5px] font-medium text-[var(--ct-ink-secondary)]">Status</span>
                            <Select
                                value={data.status}
                                onValueChange={(v) => updateServiceField('status', v as HealthStatus)}
                            >
                                <SelectTrigger className="w-full">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="healthy">Healthy</SelectItem>
                                    <SelectItem value="scaling">Scaling</SelectItem>
                                    <SelectItem value="degraded">Degraded</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    {parentTitle && (
                        <div className="rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface-subtle)] p-2.5 space-y-2">
                            <div className="flex items-center justify-between text-[11px]">
                                <span className="text-[var(--ct-ink-muted)]">Parent zone</span>
                                <span className="font-medium text-[var(--ct-ink)]">{parentTitle}</span>
                            </div>
                            <Button variant="secondary" size="sm" className="w-full" onClick={handleUnembed}>
                                <Unlink className="h-3 w-3" />
                Detach from zone
                            </Button>
                        </div>
                    )}
                </div>

                <div className="border-t border-[var(--ct-border)] p-3">
                    <Button variant="danger" className="w-full" onClick={handleDelete}>
                        <Trash2 className="h-3.5 w-3.5" />
            Delete service
                    </Button>
                </div>
            </aside>
        );
    }

    return null;
}
