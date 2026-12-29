import { fileURLToPath } from 'node:url';

import type { Browser, Locator, Page } from '@playwright/test';
import { build } from 'vite';

import { cutSheet } from '../src/dev/widget-sheets.js';
import config from '../vite.widget.config.js';
import { expect, test } from './support.js';

/*
 * The widget ships without the design-kit rules for classes it never writes, and draws as it would
 * with the whole sheets. In each state listed below, the sheet it ships is swapped for the whole one
 * on the same elements, and the computed styles of every element and of the pseudo-elements a sheet
 * here draws are compared, so nothing but the sheet can differ. A rule kept for nothing draws
 * nothing, so only the widget's budget can catch one.
 *
 * The settings are the ones a rule for the widget's own classes is written under: a wide screen,
 * one of 48rem or less and forced colors. Hover is one of the states.
 */

const HOST = 'http://127.0.0.1:4175/';
const WIDGET = 'http://localhost:4173/widget.js';
const API = 'http://127.0.0.1:4174/graphql**';

/** The widget's file as its build writes it, with design-kit's sheets left whole. */
const wholeWidget = async (): Promise<string> => {
    const built = await build({
        ...config,
        configFile: false,
        root: fileURLToPath(new URL('..', import.meta.url)),
        logLevel: 'silent',
        plugins: (config.plugins ?? []).filter(
            (plugin) => !(plugin && 'name' in plugin && plugin.name === 'widget-sheets')
        ),
        build: { ...config.build, write: false },
    });
    const outputs = Array.isArray(built) ? built : 'output' in built ? [built] : [];
    const chunk = outputs.flatMap(({ output }) => output).find(({ type }) => type === 'chunk');
    return chunk && 'code' in chunk ? chunk.code : '';
};

/** The sheet the widget on the page wears, as the browser reads it. */
const sheetOn = async (page: Page): Promise<string> => {
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    return page
        .locator('#search')
        .evaluate((host) =>
            (host.shadowRoot?.adoptedStyleSheets ?? [])
                .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
                .join('\n')
        );
};

/**
 * The whole sheet, read from a widget built with it and served in place of the one that ships. It
 * has a browser context of its own, since a shared one would serve the page under test this file
 * from its cache.
 */
const wholeSheet = async (browser: Browser): Promise<string> => {
    const body = await wholeWidget();
    const page = await browser.newPage();
    await page.route(WIDGET, async (route) =>
        route.fulfill({ response: await route.fetch(), body })
    );
    await page.goto(HOST);
    const whole = await sheetOn(page);
    await page.close();
    return whole;
};

/** What computes another way once the widget wears this sheet in place of its own. */
const differencesWith = (page: Page, css: string): Promise<string[]> =>
    page.locator('#search').evaluate((host, text) => {
        const root = host.shadowRoot;
        if (!root) return ['The widget has no shadow root'];
        const styles = () => {
            // A color on its way would still read as the one it left.
            for (const animation of document.getAnimations()) {
                if (animation.effect?.getComputedTiming().endTime !== Infinity) animation.finish();
            }
            return [host, ...root.querySelectorAll('*')].flatMap((element) =>
                [undefined, '::before', '::after', '::placeholder', '::selection'].map((pseudo) => {
                    const style = getComputedStyle(element, pseudo);
                    return {
                        of: `${element.tagName} ${element.className} ${pseudo ?? ''}`,
                        values: [...style].map(
                            (name) => `${name}: ${style.getPropertyValue(name)}`
                        ),
                    };
                })
            );
        };
        const own = root.adoptedStyleSheets;
        const other = new CSSStyleSheet();
        other.replaceSync(text);
        const before = styles();
        root.adoptedStyleSheets = [other];
        const after = styles();
        root.adoptedStyleSheets = own;
        styles();
        return before.flatMap(({ of, values }, at) =>
            values
                .filter((value, index) => value !== after[at]?.values[index])
                .map((value) => `${of} ${value}`)
        );
    }, css);

interface Parts {
    readonly page: Page;
    readonly search: Locator;
    readonly clear: Locator;
}

/** Each state in the order it is reached, with the wait for what it draws. */
const STATES: readonly {
    readonly name: string;
    readonly reach: (parts: Parts) => Promise<void>;
}[] = [
    { name: 'at rest', reach: ({ search }) => expect(search).toBeVisible() },
    {
        name: 'recent searches, with the box focused',
        reach: async ({ search, clear }) => {
            await search.focus();
            await expect(clear).toBeVisible();
        },
    },
    { name: 'Clear under the pointer', reach: ({ clear }) => clear.hover() },
    { name: 'Clear pressed', reach: ({ page }) => page.mouse.down() },
    {
        name: 'Clear focused',
        reach: async ({ page, search, clear }) => {
            // Let go off the button, so the searches stay.
            await page.mouse.move(0, 0);
            await page.mouse.up();
            await search.focus();
            await page.keyboard.press('Tab');
            await expect(clear).toBeFocused();
        },
    },
    {
        name: 'suggestions, with one reached by the arrow keys',
        reach: async ({ page, search }) => {
            await search.fill('boot');
            // One of the store's own, since the recent search that matches is listed before it answers.
            await expect(page.getByRole('option', { name: /\$/ }).first()).toBeVisible();
            await search.press('ArrowDown');
            await expect(search).toHaveAttribute('aria-activedescendant', /./);
        },
    },
    {
        name: 'nothing found',
        reach: async ({ page, search }) => {
            await search.fill('zzzzzz');
            await expect(page.getByText('0 suggestions')).toBeVisible();
        },
    },
    {
        name: 'a failure',
        reach: async ({ page, search }) => {
            await page.route(API, (route) => route.abort());
            await search.fill('jacket');
            // The words in the box, which the line a screen reader hears holds too.
            await expect(page.locator('.searchbox-note')).toBeVisible();
        },
    },
];

const opened = async (page: Page): Promise<Parts> => {
    await page.addInitScript(() => {
        localStorage.setItem('shelflens.recent', JSON.stringify(['boots', 'rain jacket']));
    });
    await page.goto(HOST);
    return {
        page,
        search: page.getByRole('combobox', { name: 'Search the store' }),
        clear: page.getByRole('button', { name: /clear/i }),
    };
};

for (const { setting, width, forcedColors } of [
    { setting: 'on a wide screen', width: 1280, forcedColors: 'none' },
    { setting: 'on a narrow screen', width: 390, forcedColors: 'none' },
    { setting: 'in forced colors', width: 1280, forcedColors: 'active' },
] as const) {
    test(`draws the same with the rules it ships as with the whole sheets, ${setting}`, async ({
        browser,
        page,
    }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ forcedColors });
        const whole = await wholeSheet(browser);
        const parts = await opened(page);
        // Rules were cut, so this is not one sheet compared with itself.
        expect((await sheetOn(page)).length).toBeLessThan(whole.length);
        for (const { name, reach } of STATES) {
            await test.step(name, async () => {
                await reach(parts);
                expect(await differencesWith(page, whole)).toEqual([]);
            });
        }
    });
}

test('would draw another way without the rules of a class it wears', async ({ page }) => {
    const parts = await opened(page);
    await parts.search.focus();
    await expect(parts.clear).toBeVisible();
    const shipped = await sheetOn(page);
    expect(await differencesWith(page, shipped)).toEqual([]);
    const without = cutSheet(shipped, (name) => name !== 'dk-button').css;
    expect(await differencesWith(page, without)).not.toEqual([]);
});
