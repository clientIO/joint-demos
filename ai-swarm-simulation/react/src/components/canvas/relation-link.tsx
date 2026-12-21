import { useCell, useLinkLayout } from '@joint/react-plus';
import type { RelationCell, RelationData } from '@/features/model';

const TOKEN_DURATION = '1.1s';

/**
 * Rendered inside every link: when an agent answers another, a glowing token
 * travels along the routed path from author to recipient. Pure SMIL: the token
 * plays once per `pulseAt` (the key restarts it) and fades itself out.
 */
export function RelationLink(data: Readonly<RelationData>) {
    const layout = useLinkLayout();
    const sourceId = useCell<RelationCell, string | undefined>((cell) => (cell.type === 'link' ? String(cell.source?.id ?? '') : undefined));
    if (!layout || data.pulseAt === undefined) return null;
    const isReversed = data.pulseFrom !== undefined && data.pulseFrom !== sourceId;
    return (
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
    );
}
