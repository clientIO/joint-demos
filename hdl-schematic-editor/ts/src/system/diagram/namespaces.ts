import { SystemEdge, SystemJunction, SystemObstacle, SystemTrunk } from './models';
/**
 * Cell namespace for the system shapes
 */
export const systemModelNamespace = {
    [SystemEdge.type]: SystemEdge,
    [SystemJunction.type]: SystemJunction,
    [SystemTrunk.type]: SystemTrunk,
    [SystemObstacle.type]: SystemObstacle,
};
