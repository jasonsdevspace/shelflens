import AxeBuilder from '@axe-core/playwright';
import {
    type APIRequestContext,
    expect,
    type Locator,
    type Page,
    test as base,
} from '@playwright/test';
import { parseCatalogFile, parseEventBatch, type StoreEvent } from '@shelflens/api';
import type { Catalog } from '@shelflens/catalog';

import { DEFAULT_DB_NAME } from '../src/worker/event-db.js';

/*
 * What the browser tests share: the test itself, which marks the tour seen
 * unless a file asks otherwise, an axe audit that names what it found, a
 * reader for the events the worker keeps, and the catalog the demo ships.
 *
 * Nothing in these tests is mocked. The page registers the worker, the
 * worker fetches the catalog and builds the store, and every request is
 * answered inside the browser, from the production build.
 */

export { expect };
export type { Locator, Page };

export const test = base.extend<{ readonly tourSeen: boolean }>({
    // The tour opens itself on a first visit. Most tests are not that visit, so the
    // tour is marked seen before the page loads, and the tour's own test says not to.
    tourSeen: [true, { option: true }],
    // Playwright hands the page on through this callback, named so it is not taken for a React hook.
    page: async ({ page, tourSeen }, provide) => {
        if (tourSeen) {
            await page.addInitScript(() => localStorage.setItem('shelflens.tour', 'seen'));
        }
        await provide(page);
    },
});

/**
 * Audits the page as it stands with axe, and fails naming each rule broken
 * and the elements that break it. A rule a page has reason to leave out is
 * named in `leaveOut`, with the reason beside the call.
 */
export const audit = async (page: Page, leaveOut: readonly string[] = []): Promise<void> => {
    expect(await violationsOf(page, leaveOut)).toEqual([]);
};

/**
 * What axe finds on the page as it stands, each as the rule broken and the
 * elements that break it, for a test that collects them before judging.
 */
export const violationsOf = async (
    page: Page,
    leaveOut: readonly string[] = []
): Promise<string[]> => {
    const builder = new AxeBuilder({ page });
    const results = await (
        leaveOut.length > 0 ? builder.disableRules([...leaveOut]) : builder
    ).analyze();
    return results.violations.map(
        (violation) =>
            `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`
    );
};

/**
 * What axe's target size rule finds in the part of the page `within` names, each target too small
 * and too close to the next for WCAG's 24px, and each it could not measure, such as one partly
 * covered, marked as left for review. Axe leaves the rule off unless asked for it.
 */
export const smallTargets = async (page: Page, within: string): Promise<string[]> => {
    const results = await new AxeBuilder({ page })
        .include(within)
        .withRules(['target-size'])
        .analyze();
    return [
        ...results.violations.flatMap((found) => found.nodes.map((node) => node.target.join(' '))),
        ...results.incomplete.flatMap((found) =>
            found.nodes.map((node) => `left for review: ${node.target.join(' ')}`)
        ),
    ];
};

/** The cards in the results' list of products, each the item that holds a product's link. */
export const cards = (page: Page) =>
    page
        .getByRole('list', { name: 'Products' })
        .getByRole('listitem')
        .filter({ has: page.locator('a[data-sku]') });

/** The card in the results for one product, by the sku its link carries. */
export const cardOf = (page: Page, sku: string) =>
    cards(page).filter({ has: page.locator(`a[data-sku="${sku}"]`) });

/** The reasons a card ranked where it did, the list under it in explain mode. */
export const reasonsOf = (page: Page, sku: string) =>
    cardOf(page, sku).getByRole('list', { name: /^Why this is result \d+$/ });

/**
 * The events the worker keeps, read from the IndexedDB the page shares
 * with it, oldest first. Nothing when the worker has kept none yet.
 */
export const keptEvents = async (page: Page): Promise<StoreEvent[]> => {
    const kept = await page.evaluate(
        (name) =>
            new Promise<unknown[]>((resolve, reject) => {
                const opening = indexedDB.open(name);
                opening.onerror = () => reject(opening.error ?? new Error('could not open'));
                opening.onsuccess = () => {
                    const db = opening.result;
                    if (!db.objectStoreNames.contains('events')) {
                        db.close();
                        resolve([]);
                        return;
                    }
                    const read = db.transaction('events').objectStore('events').getAll();
                    read.onsuccess = () => {
                        db.close();
                        resolve(read.result);
                    };
                    read.onerror = () => {
                        db.close();
                        reject(read.error ?? new Error('could not read'));
                    };
                };
            }),
        DEFAULT_DB_NAME
    );
    // Read as the store reads a batch, so an event it would refuse fails here.
    return kept.map((item) => {
        const [event] = parseEventBatch([item]) ?? [];
        if (!event)
            throw new Error(`expected an event the store accepts, not ${JSON.stringify(item)}`);
        return event;
    });
};

/**
 * The catalog the demo ships, read from the built site as a page reads it, and checked as the
 * store checks a catalog file, so one it would refuse fails here.
 */
export const shippedCatalog = async (request: APIRequestContext): Promise<Catalog> =>
    parseCatalogFile(await (await request.get('/catalog.json')).json());

/** The rules panel, opened beside the results on a wide screen, or in its drawer on a phone. */
export const rulesPanel = async (page: Page, isMobile: boolean) => {
    if (isMobile) await page.getByRole('button', { name: 'Edit rules' }).tap();
    return isMobile
        ? page.getByRole('dialog', { name: 'Rules' })
        : page.getByRole('complementary', { name: 'Rules' });
};

/** The browser's own default text size, at 16px, as a visitor sets it in their settings. */
const DEFAULT_TEXT = { standard: 16, fixed: 13 };

/**
 * Sets the browser's default text size to `scale` times the usual, as a
 * visitor's own larger text sets it. Every size here is drawn from it, and a
 * media query in rem reads it too, so the layout that larger text brings is
 * the one measured. Chromium only, through its protocol.
 */
export const setTextSize = async (page: Page, scale: number): Promise<void> => {
    const session = await page.context().newCDPSession(page);
    await session.send('Page.setFontSizes', {
        fontSizes: {
            // The protocol takes whole pixels.
            standard: Math.round(DEFAULT_TEXT.standard * scale),
            fixed: Math.round(DEFAULT_TEXT.fixed * scale),
        },
    });
    await session.detach();
};

/** Waits two frames, for what the page does on a resize or a new text size to be drawn. */
export const settle = (page: Page): Promise<void> =>
    page.evaluate(
        () =>
            new Promise<void>((done) => {
                requestAnimationFrame(() => requestAnimationFrame(() => done()));
            })
    );

/**
 * Scrolls the page with the mouse wheel and waits for the scroll to end, so nothing measured after
 * it is taken mid-scroll. A wheel's scroll is smooth, so the page can be well down after one frame
 * and still be moving for many more, carrying on under a press made in that time. It waits for a
 * scroll to end with the page at least `atLeast` pixels down, and fails naming where the page
 * stopped if none has within five seconds.
 */
export const wheelScroll = async (page: Page, by: number, atLeast = 1): Promise<void> => {
    const ended = page.evaluate(
        (least) =>
            new Promise<number>((done, fail) => {
                const timer = setTimeout(
                    () => fail(new Error(`the wheel left the page at ${String(window.scrollY)}`)),
                    5000
                );
                const onEnd = () => {
                    if (window.scrollY < least) return;
                    clearTimeout(timer);
                    document.removeEventListener('scrollend', onEnd);
                    done(window.scrollY);
                };
                document.addEventListener('scrollend', onEnd);
            }),
        atLeast
    );
    await page.mouse.wheel(0, by);
    await ended;
};

/**
 * Checks the search box marks the option the arrow keys reached with an outline in the system's
 * highlight color, as the browser resolves it, and leaves every other option without one. The
 * active option is the one the sheet styles, by its class, and the one the screen reader hears, by
 * aria-selected, and the two must agree. It reads where the options are, so a widget's shadow root
 * is read the same as the store's page, and needs more than one option, so there is a resting one
 * to compare.
 */
export const expectActiveOutlined = async (page: Page): Promise<void> => {
    const marks = await page
        .getByRole('listbox', { name: 'Suggestions' })
        .getByRole('option')
        .evaluateAll((options) => {
            const [first] = options;
            if (!first) throw new Error('no options to read the marks of');
            const probe = document.createElement('span');
            probe.style.color = 'Highlight';
            first.append(probe);
            const highlight = getComputedStyle(probe).color;
            probe.remove();
            const indexes = (keep: (option: Element) => boolean) =>
                options.flatMap((option, index) => (keep(option) ? [index] : []));
            const classed = indexes((option) => option.classList.contains('is-active'));
            return {
                highlight,
                count: options.length,
                classed,
                selected: indexes((option) => option.getAttribute('aria-selected') === 'true'),
                outlines: options.map((option, index) => {
                    const style = getComputedStyle(option);
                    return {
                        index,
                        style: style.outlineStyle,
                        width: parseFloat(style.outlineWidth),
                        color: style.outlineColor,
                    };
                }),
            };
        });
    const said = JSON.stringify(marks);
    expect(
        marks.count,
        `more than one option, so a resting one is compared: ${said}`
    ).toBeGreaterThan(1);
    expect(marks.classed, `one option the sheet marks active: ${said}`).toHaveLength(1);
    expect(marks.selected, `the option the sheet marks is the one selected: ${said}`).toEqual(
        marks.classed
    );
    const [activeIndex] = marks.classed;
    const active = marks.outlines.find(({ index }) => index === activeIndex);
    expect(active?.style, said).toBe('solid');
    expect(active?.width ?? 0, said).toBeGreaterThanOrEqual(2);
    expect(active?.color, said).toBe(marks.highlight);
    expect(
        marks.outlines.filter(({ index, style }) => index !== activeIndex && style !== 'none'),
        `resting options with an outline: ${said}`
    ).toEqual([]);
};

/**
 * Has each request for results, or for the product a page opens, fail or wait while the page asks
 * for that, and answers the rest. The page asks by its address's hash, or by `answers` once open.
 */
export const holdAnswers = (page: Page, of: 'results' | 'product' = 'results') =>
    page.addInitScript(
        (named) => {
            const answer = window.fetch.bind(window);
            const asked = () => document.documentElement.dataset['answers'] ?? window.location.hash;
            window.fetch = async (input, init) => {
                const url =
                    typeof input === 'string'
                        ? input
                        : input instanceof URL
                          ? input.href
                          : input.url;
                if (!decodeURIComponent(url).includes(named)) return answer(input, init);
                while (asked().endsWith('wait')) await new Promise((next) => setTimeout(next, 20));
                return asked().endsWith('fail')
                    ? new Response('unavailable', { status: 503 })
                    : answer(input, init);
            };
        },
        of === 'results' ? '"pageSize"' : 'variables={"sku"'
    );

/** Says how the requests `holdAnswers` watches are answered from here on. */
export const answers = (page: Page, how: 'wait' | 'fail' | 'come') =>
    page.evaluate((next) => {
        document.documentElement.dataset['answers'] = next;
    }, how);

/**
 * The words of an element that are on more than one line, each broken to fit. A line may end after
 * a hyphen, so a word with one is read in its halves.
 */
export const brokenWords = (element: Locator) =>
    element.evaluate((title) => {
        const texts = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
        const found: string[] = [];
        for (let text = texts.nextNode(); text; text = texts.nextNode()) {
            for (const word of (text.textContent ?? '').matchAll(/[^\s-]+-?/g)) {
                const range = document.createRange();
                range.setStart(text, word.index);
                range.setEnd(text, word.index + word[0].length);
                if (range.getClientRects().length > 1) found.push(word[0]);
            }
        }
        return found;
    });
