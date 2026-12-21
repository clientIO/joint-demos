import { SVGText, selectElementSize, useCell, useIsCellSelected } from '@joint/react-plus';
import { KIND_COLOR, STANCE_COLOR, initialsOf, stanceBucket, type EntityData } from '@/features/model';
import { LABEL_OFFSET, labelWrapWidth, wrapLabel } from '@/features/graph/label-declutter';
import { useIsFarView } from './level-of-detail-context';

/** Line height of a two-line name, in em. */
const LABEL_LINE_HEIGHT = '1.25em';

/**
 * An entity on the canvas: a disc sized by influence, ringed in its kind colour,
 * with initials inside and the name below. Agents get a solid ring and a stance
 * dot; a fresh post fires an expanding pulse ring.
 */
export function EntityNode(data: Readonly<EntityData>) {
    const { width } = useCell(selectElementSize);
    const isSelected = useIsCellSelected();
    const isFar = useIsFarView();
    const radius = width / 2;
    const color = KIND_COLOR[data.kind];
    const fontSize = Math.max(11, Math.round(radius * 0.46));
    const label = `${data.name}, ${data.kind}${data.isAgent ? ', agent' : ''}`;
    const discFill = data.isAgent ? `color-mix(in oklch, ${STANCE_COLOR[stanceBucket(data.stance)]} 16%, var(--color-surface))` : undefined;

    // Zoomed out, a node is a few pixels: one disc, no name, initials or badges.
    if (isFar) {
        return (
            <circle
                cx={radius}
                cy={radius}
                r={radius - 2}
                className={`entity-disc entity-disc--far${data.isAgent ? ' entity-disc--agent' : ''}${isSelected ? ' is-selected' : ''}`}
                style={{ color, fill: discFill }}
                role="img"
                aria-label={label}
            />
        );
    }

    return (
        <g className="entity-node" style={{ color }} role="img" aria-label={label}>
            {data.lastPostAt !== undefined ? (
                // Keyed on the timestamp so each post restarts the CSS pulse; it ends invisible.
                <circle key={data.lastPostAt} className="entity-pulse" cx={radius} cy={radius} r={radius - 1} />
            ) : null}
            {isSelected ? <circle cx={radius} cy={radius} r={radius + 6} className="entity-selected-ring" /> : null}
            <circle
                cx={radius}
                cy={radius}
                r={radius - 2}
                className={data.isAgent ? 'entity-disc entity-disc--agent' : 'entity-disc'}
                style={discFill ? { fill: discFill } : undefined}
            />
            <text
                x={radius}
                y={radius}
                textAnchor="middle"
                dominantBaseline="central"
                className="entity-initials"
                fontSize={fontSize}
                fontWeight={600}
            >
                {initialsOf(data.name)}
            </text>
            {data.isAgent ? (
                <circle cx={radius + radius * 0.68} cy={radius + radius * 0.68} r={5} className="entity-stance" style={{ fill: STANCE_COLOR[stanceBucket(data.stance)] }} />
            ) : null}
            {data.postCount > 0 ? (
                <g transform={`translate(${width - 4}, 2)`} className="entity-count">
                    <rect x={-14} y={-8} width={22} height={16} rx={8} />
                    <text x={-3} y={0.5} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={600}>
                        {data.postCount}
                    </text>
                </g>
            ) : null}
            <SVGText
                x={radius}
                y={width + LABEL_OFFSET}
                lineHeight={LABEL_LINE_HEIGHT}
                textAnchor="middle"
                textVerticalAnchor="top"
                fontSize={12}
                fontWeight={500}
                className={data.isLabelMuted && !isSelected ? 'entity-label is-muted' : 'entity-label'}
            >
                {wrapLabel(data.name, labelWrapWidth(width))}
            </SVGText>
        </g>
    );
}
