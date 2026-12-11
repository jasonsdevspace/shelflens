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

// The test document draws nothing, so it has no way to say whether an element is drawn, which the
// design kit asks before it moves focus. Here an element is drawn where it is on the page and
// nothing around it is hidden: no `hidden`, no `display: none`, no closed dialog or details, and,
// where asked as the browser is asked, no `visibility: hidden`. The test document reads `display`
// and `visibility` from the element's style, which is what these tests set.
/** Whether an element and everything around it is drawn, as the browser's `checkVisibility` asks. */
const drawn = (element: Element, visibilityProperty: boolean): boolean => {
    if (!element.isConnected) return false;
    for (let at: Element | null = element; at; at = at.parentElement) {
        if (at.hasAttribute('hidden') || getComputedStyle(at).display === 'none') return false;
        const around = at.parentElement;
        const shut =
            around !== null &&
            !around.hasAttribute('open') &&
            (around.localName === 'dialog' ||
                (around.localName === 'details' && at.localName !== 'summary'));
        if (shut) return false;
    }
    return !(visibilityProperty && getComputedStyle(element).visibility === 'hidden');
};

if (typeof Element !== 'undefined' && !('checkVisibility' in Element.prototype)) {
    Object.defineProperty(Element.prototype, 'checkVisibility', {
        value(this: Element, options: { readonly visibilityProperty?: boolean } = {}) {
            return drawn(this, options.visibilityProperty === true);
        },
        writable: true,
    });
}
