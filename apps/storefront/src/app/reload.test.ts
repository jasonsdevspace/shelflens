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

    it('waits while words are typed, until a search is sent', async () => {
        const { holdWords, reloadAt, reloadWhenSent } = await load();
        holdWords(true);
        reloadWhenSent();
        // Emptying the box is not the end of typing.
        holdWords(false);
        expect(reload).not.toHaveBeenCalled();
        const announced = vi.fn();
        window.addEventListener('popstate', announced);
        window.history.scrollRestoration = 'manual';
        expect(reloadAt('?q=jacket')).toBe(true);
        window.removeEventListener('popstate', announced);
        expect(reload).toHaveBeenCalledOnce();
        expect(document.location.search).toBe('?q=jacket');
        expect(announced).not.toHaveBeenCalled();
        expect(window.history.scrollRestoration).toBe('auto');
    });

    it('adds no step to the history for the search already shown', async () => {
        const { holdWords, reloadAt, reloadWhenSent } = await load();
        holdWords(true);
        reloadWhenSent();
        const { length } = window.history;
        expect(reloadAt('?q=boots')).toBe(true);
        expect(window.history).toHaveLength(length);
        expect(reload).toHaveBeenCalledOnce();
    });

    it('leaves a search to the page where no reload was put off', async () => {
        const { holdWords, reloadAt } = await load();
        holdWords(true);
        expect(reloadAt('?q=jacket')).toBe(false);
        expect(document.location.search).toBe('?q=boots');
        expect(reload).not.toHaveBeenCalled();
    });

    it('waits for a file until it is let go', async () => {
        const { holdFile, reloadWhenSent } = await load();
        holdFile(true);
        reloadWhenSent();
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

    it('waits on with no connection, and leaves the search to the page', async () => {
        const { holdWords, reloadAt, reloadIfPutOff, reloadWhenSent } = await load();
        holdWords(true);
        reloadWhenSent();
        const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
        expect(reloadAt('?q=jacket')).toBe(false);
        expect(reloadIfPutOff()).toBe(false);
        expect(reload).not.toHaveBeenCalled();
        online.mockRestore();
        expect(reloadAt('?q=jacket')).toBe(true);
        expect(reload).toHaveBeenCalledOnce();
    });
});
