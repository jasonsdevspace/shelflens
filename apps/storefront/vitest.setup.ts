import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeEach } from 'vitest';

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

// Clearing the page away can take focus with it, and design-kit then moves focus a task after the
// second frame. The last of a file's tests waits for that, so it never runs once the page is gone.
afterAll(async () => {
    if (typeof window === 'undefined') return;
    await new Promise<void>((done) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)));
    });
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

// The test document has no modal dialog, so a dialog opens and closes by its open attribute, with
// the close event a browser sends, and a press in its dialog form closes it, as in a browser.
// Held focus, Escape, the inert page behind it and a tap on the scrim need a real browser's modal
// dialog and layout, so the browser tests hold those.
if (typeof HTMLDialogElement !== 'undefined' && !('showModal' in HTMLDialogElement.prototype)) {
    Object.assign(HTMLDialogElement.prototype, {
        showModal(this: HTMLDialogElement) {
            this.open = true;
        },
        close(this: HTMLDialogElement, returnValue?: string) {
            if (!this.open) return;
            this.open = false;
            if (returnValue !== undefined) this.returnValue = returnValue;
            this.dispatchEvent(new Event('close'));
        },
        // Nothing moves here, so nothing is waited for.
        getAnimations: () => [],
    });
    document.addEventListener('submit', (event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || form.getAttribute('method') !== 'dialog') return;
        event.preventDefault();
        const { submitter } = event;
        form.closest('dialog')?.close(
            submitter instanceof HTMLButtonElement ? submitter.value : undefined
        );
    });
}
