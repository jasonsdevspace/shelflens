import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Whether a page would come back the same, which decides if a new build of the worker reloads it.
 */

const SCRIPT = 'https://store.example/shelflens/assets/main-abc.js';
const pageWith = (script: string) => `<script type="module" src="${script}"></script>`;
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
        expect(await wouldBeSame(SCRIPT)).toBe(true);
    });

    it('asks past the cache, and sends nothing of the search in the address', async () => {
        fetching.mockResolvedValue(new Response(CURRENT));
        const { wouldBeSame } = await load();
        await wouldBeSame(SCRIPT);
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
        expect(await wouldBeSame(SCRIPT)).toBe(false);
    });

    it('says no with no answer', async () => {
        fetching.mockRejectedValue(new TypeError('offline'));
        const { wouldBeSame } = await load();
        expect(await wouldBeSame(SCRIPT)).toBe(false);
    });

    it('says no once anything has failed, before the server is asked or while it answers', async () => {
        const { askFailed, wouldBeSame } = await load();
        fetching.mockImplementation(() => {
            askFailed();
            return Promise.resolve(new Response(CURRENT));
        });
        expect(await wouldBeSame(SCRIPT)).toBe(false);
        expect(await wouldBeSame(SCRIPT)).toBe(false);
        expect(fetching).toHaveBeenCalledOnce();
    });
});
