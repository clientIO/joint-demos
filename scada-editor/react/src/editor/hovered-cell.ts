import { createContext } from 'react';
import type { CellId } from '@joint/react-plus';

/** The cell framed under the pointer: what a click there selects (see `HoveredCellProvider`); `null` - none. */
export const HoveredCellContext = createContext<CellId | null>(null);
