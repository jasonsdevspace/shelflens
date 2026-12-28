import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Whether a page would come back the same, which decides if a new build of the worker reloads it.
 */

const SCRIPT = 'https://store.example/shelflens/assets/main-abc.js';
const pageWith = (script: string) => `<script type="module" src="${script}"></script>`;
const VISIT = Promise.resolve({ version: 'v1' });
const CURRENT = pageWith('/shelflens/assets/main-abc.js');

/** The module afresh, since a failure is remembered for as long as a page is open. */
const load = async () => {
    vi.resetModules();
    return import('./reload.js');
};

describe('whether a reload would bring the same page', () => {
    const fetching = vi.fn<typeof fetch>();

    beforeEach(() => {
        fetching.mockReset();
        vi.stubGlobal('fetch', fetching);
        window.history.replaceState(null, '', '/shelflens/?q=a+secret');
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        window.history.replaceState(null, '', '/');
    });

    it('says yes where the server gives a page that runs this script', async () => {
        fetching.mockResolvedValue(new Response(CURRENT));
        const { wouldBeSame } = await load();
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(true);
    });

    it('asks past the cache, and sends nothing of the search in the address', async () => {
        fetching.mockResolvedValue(new Response(CURRENT));
        const { wouldBeSame } = await load();
        await wouldBeSame(SCRIPT, VISIT);
        expect(fetching).toHaveBeenCalledExactlyOnceWith(
            '/shelflens/',
            expect.objectContaining({ cache: 'no-cache' })
        );
    });

    it.each([
        ['a page that runs another script', () => new Response(pageWith('/assets/main-new.js'))],
        ['a page of someone else, such as a sign-in', () => new Response('<h1>Sign in</h1>')],
        ['an error that names this script', () => new Response(CURRENT, { status: 503 })],
    ])('says no to %s', async (_, answer) => {
        fetching.mockResolvedValue(answer());
        const { wouldBeSame } = await load();
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(false);
    });

    it('says no with no answer', async () => {
        fetching.mockRejectedValue(new TypeError('offline'));
        const { wouldBeSame } = await load();
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(false);
    });

    it('says no once anything has failed, before the server is asked or while it answers', async () => {
        const { askFailed, wouldBeSame } = await load();
        fetching.mockImplementation(() => {
            askFailed();
            return Promise.resolve(new Response(CURRENT));
        });
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(false);
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(false);
        expect(fetching).toHaveBeenCalledOnce();
    });

    it.each([
        ['the store the page shows', 'v1', true],
        ['nothing shown yet', undefined, true],
        ['other products or rules', 'v0', false],
    ])('compares the store of the new worker, with %s', async (_, version, same) => {
        fetching.mockImplementation(() => Promise.resolve(new Response(CURRENT)));
        const { nowShowing, wouldBeSame } = await load();
        const done = nowShowing(() => version);
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(same);
        done();
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(true);
    });

    it('says no where the new worker did not answer the visit', async () => {
        fetching.mockResolvedValue(new Response(CURRENT));
        const { wouldBeSame } = await load();
        expect(await wouldBeSame(SCRIPT, Promise.resolve(undefined))).toBe(false);
    });

    it.each([
        ['the new worker answers a suggestion meanwhile', 'v0', 'v1'],
        ['the old worker answers a search meanwhile', undefined, 'v0'],
    ])('says no over older results where %s', async (_, before, after) => {
        const { nowShowing, wouldBeSame } = await load();
        let version = before;
        nowShowing(() => version);
        fetching.mockImplementation(() => {
            version = after;
            return Promise.resolve(new Response(CURRENT));
        });
        expect(await wouldBeSame(SCRIPT, VISIT)).toBe(false);
    });

    it('says no to an older page without waiting for the new worker', async () => {
        fetching.mockResolvedValue(new Response('<script src="/assets/other.js"></script>'));
        const { wouldBeSame } = await load();
        expect(await wouldBeSame(SCRIPT, new Promise(() => {}))).toBe(false);
    });
});
