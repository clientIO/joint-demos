import type { CellId } from '@joint/react-plus';
import { useAppSelector } from '@/store/store';

/** The agent behind an entity, if it speaks. */
export function useAgentOf(entityId: CellId) {
    return useAppSelector((state) => state.simulation.agents.find((candidate) => candidate.entityId === entityId));
}
