import { useCell, useCellId, useLinkLayout } from '@joint/react-plus';
import type { RelationCell, RelationData } from '@/features/model';
import { useIsLinkHovered } from '@/features/graph/hovered-link';

const TOKEN_DURATION = '1.1s';

/**
 * Rendered inside every link, and empty for nearly all of them: only a link
 * that is hovered or carrying a reply subscribes to its layout. With thousands
 * of ties, following every route (or the selection) per layout frame is the cost.
 */
export function RelationLink(data: Readonly<RelationData>) {
    const isHovered = useIsLinkHovered(String(useCellId()));
    if (!isHovered && data.pulseAt === undefined) return null;
    return <LinkOverlay data={data} isLabelShown={isHovered} />;
}

/**
 * The tie's label at its middle, and, when an agent answers another, a glowing
 * token travelling the route from author to recipient. Pure SMIL: the token
 * plays once per `pulseAt` (the key restarts it) and fades itself out.
 */
function LinkOverlay({ data, isLabelShown }: { readonly data: Readonly<RelationData>; readonly isLabelShown: boolean }) {
    const layout = useLinkLayout();
    const sourceId = useCell<RelationCell, string | undefined>((cell) => (cell.type === 'link' ? String(cell.source?.id ?? '') : undefined));
    if (!layout) return null;
    const isReversed = data.pulseFrom !== undefined && data.pulseFrom !== sourceId;
    return (
        <>
            {isLabelShown ? (
                <text className="relation-label" x={(layout.sourceX + layout.targetX) / 2} y={(layout.sourceY + layout.targetY) / 2} textAnchor="middle" dominantBaseline="central">
                    {data.label}
                </text>
            ) : null}
            {data.pulseAt === undefined ? null : (
                <g key={data.pulseAt} className="relation-token" aria-hidden="true">
                    <circle r={9} className="relation-token-halo">
                        <animateMotion dur={TOKEN_DURATION} path={layout.d} keyPoints={isReversed ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" fill="freeze" />
                        <animate attributeName="opacity" values="0.6;0.6;0" keyTimes="0;0.85;1" dur={TOKEN_DURATION} fill="freeze" />
                    </circle>
                    <circle r={4}>
                        <animateMotion dur={TOKEN_DURATION} path={layout.d} keyPoints={isReversed ? '1;0' : '0;1'} keyTimes="0;1" calcMode="linear" fill="freeze" />
                        <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.85;1" dur={TOKEN_DURATION} fill="freeze" />
                    </circle>
                </g>
            )}
        </>
    );
}
