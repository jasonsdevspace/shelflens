import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterEach, beforeEach } from 'vitest';

import { shippedRootLines } from './src/dev/shipped-roots.js';
import { listenForStatus, stopListening } from './src/test/heard.js';

// What each test hears on the design kit's status line, from its start.
beforeEach(() => {
    listenForStatus();
});

afterEach(() => {
    stopListening();
    cleanup();
});

// The constant the page's build writes in, as the build writes it.
Object.assign(globalThis, { __SHIPPED_ROOTS__: shippedRootLines() });

// The test document does not scroll, and some tests have no document at all. The
// search box scrolls its highlighted option into view, so the document is given a way.
if (typeof Element !== 'undefined' && !('scrollIntoView' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
        value: () => undefined,
        writable: true,
    });
}
