import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { act, render, screen, within } from '@testing-library/react';
import { type ReactNode, StrictMode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { App } from '../App.jsx';
import { jasonbyLayout, JasonbyLogo } from '../jasonby/Jasonby.jsx';
import { jasonbyRoom } from '../jasonby/Rooms.jsx';
import { GUIDED_TOUR } from '../tour/guided.js';
import { TryPage } from '../try/TryPage.jsx';
import { DESIGNS } from './designs.js';
import { roomFor } from './PageTop.jsx';
import { Preparing } from './Preparing.jsx';
import { drawFirst, firstScreen, pageOf, WIDGET_WAITING } from './shell.jsx';
import { STORE_ROOM } from './StoreRoom.jsx';

/*
 * The build puts each page's first screen into its HTML. The script then
 * hydrates it, so what it draws first has to be the same markup, or the
 * page moves as the script takes over and the waiting lines start again.
 */

const waiting = new Promise<void>(() => undefined);

/**
 * A page's first screen as the browser holds it once it reads the page's HTML, written out as the
 * script's drawing is. The two write a field differently, with and without a closing slash, though
 * the browser builds the same field from both, and a script never draws what a `noscript` holds. The
 * script writes the whole address of each link between the designs, so those are read as addresses.
 */
const asRead = (html: string): string => {
    const page = document.createElement('div');
    page.innerHTML = html;
    for (const line of page.querySelectorAll('noscript')) line.replaceChildren();
    for (const link of page.querySelectorAll<HTMLAnchorElement>('.designs a')) {
        link.setAttribute('href', link.href);
    }
    return page.innerHTML;
};

/** What the page's bar of designs holds, as its script reads it before it draws. */
const designsIn = (html: string): string | undefined => {
    const page = document.createElement('div');
    page.innerHTML = html;
    return page.querySelector('.designs')?.innerHTML;
};

/** The logo's shapes in a page's first screen, as Jasonby's script reads them. */
const logoIn = (html: string) => {
    const page = document.createElement('div');
    page.innerHTML = html;
    return page.querySelector('.jasonby-logo')?.innerHTML ?? '';
};

const store = (
    <App
        apiUrl="http://store.test/graphql"
        eventsUrl="http://store.test/events"
        rulesUrl="http://store.test/rules"
        ready={waiting}
        tour={GUIDED_TOUR}
        room={STORE_ROOM}
        designs={designsIn(firstScreen('/index.html'))}
    />
);

/** Jasonby's page as its script draws it, without what shows only once the store is ready. */
const jasonby = (
    <App
        apiUrl="http://store.test/graphql"
        eventsUrl="http://store.test/events"
        rulesUrl="http://store.test/rules"
        ready={waiting}
        brand={<JasonbyLogo shapes={logoIn(firstScreen('/jasonby/index.html'))} />}
        room={jasonbyRoom}
        parts={{ layout: jasonbyLayout }}
        designs={designsIn(firstScreen('/jasonby/index.html'))}
    />
);

/** Each design's page as its script draws it, by the design's path on the list. */
const DESIGN_PAGES: Readonly<Record<string, ReactNode>> = { '': store, 'jasonby/': jasonby };

/**
 * Hydrates the page's first screen as the page's script does, and answers with what React found
 * wrong, which is nothing where the two match.
 */
const hydrate = async (html: string, page: ReactNode) => {
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const lines = [...container.querySelectorAll('.dk-waiting')];
    const links = [...container.querySelectorAll('.designs a')];
    let root: Root | undefined;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const recovered: unknown[] = [];
    try {
        // Hydration runs as a task of its own, which an async act waits out.
        await act(async () => {
            root = hydrateRoot(container, <StrictMode>{page}</StrictMode>, {
                onRecoverableError: (error) => recovered.push(error),
            });
            await Promise.resolve();
        });
        return {
            problems: [...recovered, ...errors.mock.calls],
            kept: lines.every((line) => line.isConnected),
            lines: lines.length,
            links: links.length,
            linksKept: links.every((link) => link.isConnected),
            linksShown: container.querySelectorAll('.designs a').length,
        };
    } finally {
        errors.mockRestore();
        act(() => {
            root?.unmount();
        });
        container.remove();
    }
};

describe('the first screen in the page', () => {
    it('is what the store draws first', () => {
        const { container } = render(store, { wrapper: StatusProvider });
        expect(asRead(container.innerHTML)).toBe(asRead(firstScreen('/index.html')));
    });

    it("is what the page for a visitor's products draws first", () => {
        const { container } = render(
            <TryPage ready={waiting} reader={Promise.resolve(undefined)} base="/try/" />
        );
        expect(asRead(container.innerHTML)).toBe(asRead(firstScreen('/try/index.html')));
    });

    it("is what Jasonby's page draws first, under its own name", () => {
        const html = firstScreen('/jasonby/index.html');
        const { container } = render(jasonby, { wrapper: StatusProvider });
        expect(asRead(container.innerHTML)).toBe(asRead(html));
        const header = within(screen.getByRole('banner'));
        expect(header.getByRole('link', { name: 'Jasonby' })).toHaveAttribute('href', './');
        expect(screen.queryByText('ShelfLens')).toBeNull();
    });

    it('is hydrated by the store, which keeps its waiting lines', async () => {
        const hydrated = await hydrate(
            firstScreen('/index.html'),
            <StatusProvider>{store}</StatusProvider>
        );
        expect(hydrated.problems).toEqual([]);
        expect(hydrated.lines).toBe(3);
        expect(hydrated.kept).toBe(true);
    });

    it("is hydrated by the page for a visitor's products, which keeps its waiting lines", async () => {
        const hydrated = await hydrate(
            firstScreen('/try/index.html'),
            <TryPage ready={waiting} reader={Promise.resolve(undefined)} base="/try/" />
        );
        expect(hydrated.problems).toEqual([]);
        expect(hydrated.lines).toBe(3);
        expect(hydrated.kept).toBe(true);
    });

    it("is hydrated by Jasonby's page, which keeps its waiting lines", async () => {
        const hydrated = await hydrate(
            firstScreen('/jasonby/index.html'),
            <StatusProvider>{jasonby}</StatusProvider>
        );
        expect(hydrated.problems).toEqual([]);
        expect(hydrated.lines).toBe(3);
        expect(hydrated.kept).toBe(true);
    });

    it('is what a page with a name of its own and no tour draws first, and is hydrated by it', async () => {
        const given = {
            brand: <span>Another shop</span>,
            room: roomFor(),
        };
        const page = (
            <StatusProvider>
                <App
                    apiUrl="http://store.test/graphql"
                    eventsUrl="http://store.test/events"
                    rulesUrl="http://store.test/rules"
                    ready={waiting}
                    {...given}
                />
            </StatusProvider>
        );
        const html = drawFirst({ home: './', main: 'content dk-padded', ...given });
        expect(html).toContain('Another shop');
        expect(html).not.toContain('>ShelfLens<');
        const { container, unmount } = render(page);
        expect(asRead(container.innerHTML)).toBe(asRead(html));
        unmount();
        expect((await hydrate(html, page)).problems).toEqual([]);
    });

    describe.each(DESIGNS)('in the design "$name"', ({ name, path }) => {
        const html = firstScreen(pageOf(path));
        const page = DESIGN_PAGES[path];

        it('has its page here, drawn as its script draws it', () => {
            expect(page, `DESIGN_PAGES has no page for ${path}`).toBeDefined();
        });

        it('has a link to each design in order, its own marked as the current page', () => {
            const drawn = document.createElement('div');
            drawn.innerHTML = html;
            const bar = drawn.querySelector('nav[aria-label="Demo design"]');
            const links = [...(bar?.querySelectorAll('a') ?? [])];
            expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual(
                DESIGNS.map((design) => [design.name, `/${design.path}`])
            );
            const current = links.filter((link) => link.getAttribute('aria-current') === 'page');
            expect(current.map((link) => link.textContent)).toEqual([name]);
            // Said by its state, so the mark is for the eye alone, and the filled one is the other.
            expect(current[0]?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
            expect(links.filter((link) => link.matches('.dk-button-accent'))).toEqual(
                links.filter((link) => !current.includes(link))
            );
            // Under the strip and over the store's own header.
            expect(bar?.previousElementSibling).toHaveClass('dk-strip');
            expect(bar?.nextElementSibling?.localName).toBe('header');
        });

        it('keeps the links of its page as the script takes over', async () => {
            const hydrated = await hydrate(html, <StatusProvider>{page}</StatusProvider>);
            expect(hydrated.problems).toEqual([]);
            expect(hydrated.links).toBe(DESIGNS.length);
            expect(hydrated.linksKept).toBe(true);
        });

        it('keeps the links where the script has to draw the page again', async () => {
            // A word the script does not draw, as a browser extension can leave, sends React back to
            // drawing the whole page.
            const changed = html.replace('Preparing the store.', 'Another line.');
            expect(changed).not.toBe(html);
            const hydrated = await hydrate(changed, <StatusProvider>{page}</StatusProvider>);
            expect(hydrated.problems).not.toEqual([]);
            expect(hydrated.linksShown).toBe(DESIGNS.length);
        });
    });

    it("gives the page for a visitor's products no bar, since it has the one design", () => {
        expect(firstScreen('/try/index.html')).not.toContain('Demo design');
    });

    it('tells a browser with JavaScript turned off what to do', () => {
        for (const html of [firstScreen('/index.html'), WIDGET_WAITING]) {
            expect(html).toMatch(
                /<noscript><p class="dk-muted">[^<]+ needs JavaScript\. Turn it on in this browser and reload the page\.<\/p><\/noscript>/
            );
        }
    });

    it('refuses a page it has no first screen for', () => {
        expect(() => firstScreen('/about/index.html')).toThrow('/about/index.html');
    });
});

describe('the wait for the store', () => {
    it("says it in the kit's waiting lines, each a status of its own, the later ones waiting longer", () => {
        render(<Preparing />);
        const statuses = document.querySelectorAll('[role="status"]');
        expect([...statuses].map((status) => status.className)).toEqual([
            'dk-waiting',
            'dk-waiting first-visit',
            'dk-waiting stalled',
        ]);
        for (const status of statuses) {
            expect(status.children).toHaveLength(1);
            expect(status.firstElementChild).toHaveClass('dk-loading');
            // Kept out of a busy part, which would hold it out of what a screen reader reads.
            expect(status.closest('[aria-busy]')).toBeNull();
        }
        expect(screen.getByText('Preparing the store.')).toBeInTheDocument();
        expect(screen.getByText(/^A first visit takes longer/)).toBeInTheDocument();
        expect(screen.getByText(/Reload the page to try again\.$/)).toBeInTheDocument();
    });

    it('waits on the widget pages in the same line', () => {
        const page = document.createElement('div');
        page.innerHTML = WIDGET_WAITING;
        const status = page.querySelector('[role="status"]');
        expect(status).toHaveClass('dk-waiting');
        expect(status?.firstElementChild).toHaveClass('dk-loading');
        expect(status).toHaveTextContent('Loading the search box.');
    });
});
