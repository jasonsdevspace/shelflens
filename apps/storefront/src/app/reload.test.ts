import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * When a page that a new build has taken over loads again: at once, or once the visitor has sent or
 * let go of what a reload would lose.
 */

/** The module afresh, since what is held is remembered for as long as a page is open. */
const load = async () => {
    vi.resetModules();
    return import('./reload.js');
};

/** Goes to an address as the page does, and announces it. */
const go = (address: string) => {
    window.history.pushState(null, '', address);
    window.dispatchEvent(new PopStateEvent('popstate'));
};

describe('a reload for a new build', () => {
    const reload = vi.fn();

    beforeEach(() => {
        reload.mockReset();
        window.history.replaceState(null, '', '/?q=boots');
        // jsdom's own reload only reports that it is not there.
        vi.stubGlobal('location', {
            get pathname() {
                return document.location.pathname;
            },
            get search() {
                return document.location.search;
            },
            reload,
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        window.history.replaceState(null, '', '/');
    });

    it('comes at once where the visitor holds nothing', async () => {
        const { reloadWhenSent } = await load();
        reloadWhenSent();
        expect(reload).toHaveBeenCalledOnce();
    });

    it('waits while words are typed, until the address has another search', async () => {
        const { holdWords, reloadWhenSent } = await load();
        holdWords(true);
        reloadWhenSent();
        // Emptying the box is not the end of typing, and a link within the page is not a search.
        holdWords(false);
        go('/?q=boots#main-content');
        expect(reload).not.toHaveBeenCalled();
        go('/?q=jacket');
        expect(reload).toHaveBeenCalledOnce();
    });

    it('waits for a file until it is let go, whatever the address does meanwhile', async () => {
        const { holdFile, reloadWhenSent } = await load();
        holdFile(true);
        reloadWhenSent();
        go('/');
        expect(reload).not.toHaveBeenCalled();
        holdFile(false);
        expect(reload).toHaveBeenCalledOnce();
    });

    it('lands early for a page that asks, and only where one was put off', async () => {
        const { holdFile, holdWords, reloadIfPutOff, reloadWhenSent } = await load();
        holdFile(true);
        holdFile(false);
        expect(reloadIfPutOff()).toBe(false);
        expect(reload).not.toHaveBeenCalled();
        holdWords(true);
        reloadWhenSent();
        expect(reloadIfPutOff()).toBe(true);
        expect(reload).toHaveBeenCalledOnce();
    });
});
