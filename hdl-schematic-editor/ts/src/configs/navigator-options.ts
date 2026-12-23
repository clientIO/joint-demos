import { SimplifiedNodeView } from '../diagram/views';
import { SystemObstacle } from '../system/diagram/models';

import type { dia } from '@joint/plus';

export const paperOptions: dia.Paper.Options = {
    // Use simplified element view for the navigator minimap
    elementView: () => SimplifiedNodeView as typeof dia.ElementView,
    // The obstacles (the label areas) are not displayed
    cellVisibility: (cell) => !SystemObstacle.isObstacle(cell),
    defaultConnector: {
        name: 'normal'
    }
};
