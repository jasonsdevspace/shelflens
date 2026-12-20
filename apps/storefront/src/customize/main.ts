import { attachContents, attachCopyButton } from '@jasonsdevspace/design-kit/controls';

import { startAnalytics } from '../analytics.js';

/**
 * The guide to making the store a brand's own. The page reads whole without this script, which
 * counts the visit, marks the section in view in the contents and makes the copy buttons work.
 */
startAnalytics();

const contents = document.querySelector<HTMLElement>('.dk-contents');
if (contents) attachContents(contents);

const status = document.querySelector<HTMLElement>('[role="log"]');
for (const button of document.querySelectorAll<HTMLButtonElement>('.dk-copy')) {
    const block = button.closest('.dk-code-head')?.nextElementSibling;
    if (status && block instanceof HTMLElement) {
        attachCopyButton(button, { source: () => block, status });
    }
}
