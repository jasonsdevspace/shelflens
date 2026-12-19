import { Button } from '@jasonsdevspace/design-kit/react';

import { roomFor } from './PageTop.jsx';
import type { Arriving } from './parts.js';

/** What the store's own page waits for: the pieces of the shipped catalog, and the tour. */
export const STORE_ROOM: Arriving = { ...roomFor(), tour: <Button>Tour</Button> };
