import { createContext } from 'react';

/**
 * Whether the column a part is drawn in stays in view beside the results. A pinned column does not
 * move as the page scrolls, so what brings a part of it into view has to do so again once the
 * column lets go.
 */
export const Pinned = createContext(false);
