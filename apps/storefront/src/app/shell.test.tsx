import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { act, render, screen } from '@testing-library/react';
import { type ReactNode, StrictMode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { App } from '../App.jsx';
import { GUIDED_TOUR } from '../tour/guided.js';
import { TryPage } from '../try/TryPage.jsx';
import { MastheadRoom, ViewerRoom as TarrowbyViewerRoom } from '../your-brand/Rooms.jsx';
import { TarrowbyLogo } from '../your-brand/Tarrowby.jsx';
import { Preparing } from './Preparing.jsx';
import { drawFirst, firstScreen, WIDGET_WAITING } from './shell.jsx';
import { SwitchesRoom, ViewerRoom, WaitingRoom } from './WaitingRoom.jsx';

/*
 * The build puts each page's first screen into its HTML. The script then
 * hydrates it, so what it draws first has to be the same markup, or the
 * page moves as the script takes over and the waiting lines start again.
 */

const waiting = new Promise<void>(() => undefined);

/**
 * A page's first screen as the browser holds it once it reads the page's HTML, written out as the
 * script's drawing is. The two write a field differently, with and without a closing slash, though
 * the browser builds the same field from both, and a script never draws what a `noscript` holds.
 */
const asRead = (html: string): string => {
    const page = document.createElement('div');
    page.innerHTML = html;
    for (const line of page.querySelectorAll('noscript')) line.replaceChildren();
    return page.innerHTML;
};

const store = (
    <App
        apiUrl="http://store.test/graphql"
        eventsUrl="http://store.test/events"
        rulesUrl="http://store.test/rules"
        ready={waiting}
        tour={GUIDED_TOUR}
        room={<WaitingRoom />}
        toolsRoom={<SwitchesRoom />}
    />
);

/**
 * Tarrowby's page as its script draws it, without what shows only once the store is ready. Its rooms
 * are its own, and the first screen is drawn with the store's, so the two cannot come to differ.
 */
const tarrowby = (
    <App
        apiUrl="http://store.test/graphql"
        eventsUrl="http://store.test/events"
        rulesUrl="http://store.test/rules"
        ready={waiting}
        brand={<TarrowbyLogo />}
        room={<MastheadRoom />}
        toolsRoom={<TarrowbyViewerRoom />}
    />
);

/**
 * Hydrates the page's first screen as the page's script does, and answers with what React found
 * wrong, which is nothing where the two match.
 */
const hydrate = async (html: string, page: ReactNode) => {
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const lines = [...container.querySelectorAll('.dk-waiting')];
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
        expect(container.innerHTML).toBe(asRead(firstScreen('/index.html')));
    });

    it("is what the page for a visitor's products draws first", () => {
        const { container } = render(<TryPage ready={waiting} base="/try/" />);
        expect(container.innerHTML).toBe(asRead(firstScreen('/try/index.html')));
    });

    it("is what Tarrowby's page draws first, under its own name", () => {
        const html = firstScreen('/your-brand/index.html');
        const { container } = render(tarrowby, { wrapper: StatusProvider });
        expect(container.innerHTML).toBe(asRead(html));
        expect(screen.getByRole('link', { name: 'Tarrowby' })).toHaveAttribute('href', './');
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
            <TryPage ready={waiting} base="/try/" />
        );
        expect(hydrated.problems).toEqual([]);
        expect(hydrated.lines).toBe(3);
        expect(hydrated.kept).toBe(true);
    });

    it("is hydrated by Tarrowby's page, which keeps its waiting lines", async () => {
        const hydrated = await hydrate(
            firstScreen('/your-brand/index.html'),
            <StatusProvider>{tarrowby}</StatusProvider>
        );
        expect(hydrated.problems).toEqual([]);
        expect(hydrated.lines).toBe(3);
        expect(hydrated.kept).toBe(true);
    });

    it('is what a page with a name of its own and no tour draws first, and is hydrated by it', async () => {
        const given = {
            brand: <span>Another shop</span>,
            room: <WaitingRoom />,
            toolsRoom: <ViewerRoom />,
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
        expect(container.innerHTML).toBe(asRead(html));
        unmount();
        expect((await hydrate(html, page)).problems).toEqual([]);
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
