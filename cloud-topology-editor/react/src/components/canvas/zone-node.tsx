import type { MouseEvent } from 'react';
import { selectElementSize, useCell, useCellId, useGraph } from '@joint/react';
import { ZONE_STYLE_TOKENS } from '@/data/catalog';
import { ZONE_HEADER_HEIGHT, fitZoneToChildren } from '@/lib/zone-layout';
import type { ZoneNodeData } from '@/types/topology';

interface ZoneNodeProps {
  readonly data: ZoneNodeData;
  readonly selectedCellId: string | null;
}

export function ZoneNode({ data, selectedCellId }: ZoneNodeProps) {
    const cellId = useCellId();
    const isSelected = String(cellId) === selectedCellId;
    const { width, height } = useCell(selectElementSize);
    const { graph } = useGraph();
    const tokens = ZONE_STYLE_TOKENS[data.zoneKind];

    const handleToggleCollapse = (event: MouseEvent<SVGGElement>) => {
        event.stopPropagation();
        const cell = graph.getCell(cellId);
        if (!cell || !cell.isElement()) return;

        const nextCollapsed = !data.collapsed;
        graph.startBatch('toggle-zone-collapse');
        try {
            cell.prop('data/collapsed', nextCollapsed);
            fitZoneToChildren(cell, nextCollapsed);

            // Refit ancestor zones so outer VPC stays cleanly wrapped around nested subnets.
            let ancestor = cell.getParentCell();
            while (ancestor && ancestor.isElement()) {
                if (!ancestor.prop('data/collapsed')) {
                    fitZoneToChildren(ancestor, false);
                }
                ancestor = ancestor.getParentCell();
            }
        } finally {
            graph.stopBatch('toggle-zone-collapse');
        }
    };

    const stopDragPropagation = (event: MouseEvent<SVGGElement>) => {
        event.stopPropagation();
    };

    const badgeWidth = tokens.badge.length * 6.5 + 16;
    const collapseBtnX = Math.max(width - 30, 120);

    return (
        <g>
            {/* Container body */}
            <rect
                x={0}
                y={0}
                width={width}
                height={height}
                rx={12}
                ry={12}
                fill={tokens.fill}
                stroke={isSelected ? 'var(--ct-accent)' : tokens.stroke}
                strokeWidth={isSelected ? 2.2 : 1.5}
                strokeDasharray={data.zoneKind === 'vpc' ? '7 4' : undefined}
            />

            {/* Header bar */}
            <path
                d={
                    data.collapsed
                        ? `M 12 0 H ${width - 12} Q ${width} 0 ${width} 12 V ${height - 12} Q ${width} ${height} ${width - 12} ${height} H 12 Q 0 ${height} 0 ${height - 12} V 12 Q 0 0 12 0 Z`
                        : `M 12 0 H ${width - 12} Q ${width} 0 ${width} 12 V ${ZONE_HEADER_HEIGHT} H 0 V 12 Q 0 0 12 0 Z`
                }
                fill={tokens.header}
                stroke={isSelected ? 'var(--ct-accent)' : tokens.stroke}
                strokeWidth={isSelected ? 1.5 : 1}
            />

            {/* Zone type pill */}
            <rect
                x={12}
                y={10}
                width={badgeWidth}
                height={20}
                rx={5}
                fill={tokens.stroke}
                fillOpacity={0.14}
                stroke={tokens.stroke}
                strokeOpacity={0.35}
                strokeWidth={1}
            />
            <text
                x={12 + badgeWidth / 2}
                y={20.5}
                textAnchor="middle"
                dominantBaseline="central"
                fill={tokens.stroke}
                fontSize={10.5}
                fontWeight={600}
                fontFamily="var(--ct-font-sans)"
            >
                {tokens.badge}
            </text>

            {/* Title */}
            <text
                x={22 + badgeWidth}
                y={20.5}
                dominantBaseline="central"
                fill="var(--ct-ink)"
                fontSize={12.5}
                fontWeight={600}
                fontFamily="var(--ct-font-sans)"
            >
                {data.title}
            </text>

            {/* CIDR metadata (shown only when header has generous room so it never overlaps title) */}
            {!data.collapsed && width > 330 && (
                <text
                    x={collapseBtnX - 10}
                    y={20.5}
                    textAnchor="end"
                    dominantBaseline="central"
                    fill="var(--ct-ink-muted)"
                    fontSize={11}
                    fontWeight={500}
                    fontFamily="var(--ct-font-mono)"
                >
                    {data.cidr}
                </text>
            )}

            {/* Collapse / Expand toggle button */}
            <g
                transform={`translate(${collapseBtnX}, 10)`}
                style={{ cursor: 'pointer' }}
                onMouseDown={stopDragPropagation}
                onClick={handleToggleCollapse}
                role="button"
                aria-label={data.collapsed ? `Expand ${data.title}` : `Collapse ${data.title}`}
            >
                <rect
                    width={20}
                    height={20}
                    rx={5}
                    fill="var(--ct-surface)"
                    stroke="var(--ct-border-strong)"
                    strokeWidth={1}
                />
                <path
                    d={data.collapsed ? 'M 7 6 L 13 10 L 7 14' : 'M 6 8 L 10 13 L 14 8'}
                    fill="none"
                    stroke="var(--ct-ink-secondary)"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </g>
        </g>
    );
}
