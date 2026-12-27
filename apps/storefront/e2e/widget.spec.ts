import { audit, expect, expectActiveOutlined, setTextSize, test } from './support.js';

/*
 * The widget on a page that is not the store's: a React of its own, styles
 * that reach every list item, button and input, a banner stacked over
 * everything and a box that clips what it holds. The widget keeps its
 * look, its place and its React. Playwright's locators see into the
 * widget's shadow root, and axe audits it.
 */

test('keeps its look, its place over the host and its own React, and sends a search to the store', async ({
    page,
}) => {
    await page.goto('/widget/');
    await expect(page).toHaveTitle('ShelfLens on another page');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();

    // The host's own React keeps counting once the widget is mounted.
    await page.getByRole('button', { name: 'Count' }).click();
    await expect(page.getByText(/own React has counted 1/)).toBeVisible();

    // The host's rules reach its own input and list items, and not the widget's. Its
    // selectors see no input at all, since the box is in the widget's own tree.
    const boxFont = await search.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(boxFont).not.toContain('monospace');
    // The clipping box hands everything in it a crosshair, and the widget sets it aside.
    const frameCursor = await page
        .locator('.shelflens')
        .evaluate((el) => getComputedStyle(el).cursor);
    expect(frameCursor).toBe('auto');
    expect(await page.evaluate(() => document.querySelectorAll('.host input').length)).toBe(0);

    // The pointer rests where the Count button was, which the list may open under,
    // and an option under the pointer is highlighted. Parked out of the way.
    await page.mouse.move(0, 0);
    await search.fill('boot');
    const listbox = page.getByRole('listbox', { name: 'Suggestions' });
    await expect(listbox).toBeVisible();
    const option = listbox.getByRole('option').first();
    const optionStyle = await option.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
            color: style.color,
            listStyle: style.listStyleType,
            font: style.fontFamily,
            cursor: style.cursor,
        };
    });
    expect(optionStyle.color).not.toBe('rgb(183, 71, 42)');
    expect(optionStyle.listStyle).toBe('none');
    expect(optionStyle.font).not.toContain('Georgia');
    expect(optionStyle.cursor).toBe('pointer');

    // The list is in the top layer: over the host's banner and out of the clipping box.
    const box = await listbox.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
        // The middle of the part of the list a visitor sees. Where the room beside the box is
        // short, the list scrolls inside a popover held to the viewport, so the list's own middle
        // can lie past what shows.
        const shown = await listbox.evaluate((list) => {
            const frame = list.closest('[popover]') ?? list;
            const a = list.getBoundingClientRect();
            const b = frame.getBoundingClientRect();
            const top = Math.max(a.top, b.top, 0);
            const bottom = Math.min(a.bottom, b.bottom, window.innerHeight);
            return { x: a.left + a.width / 2, y: (top + bottom) / 2, tall: bottom - top };
        });
        // At least a whole suggestion shows, so the list can be used where it opens.
        const option = await listbox.getByRole('option').first().boundingBox();
        expect(shown.tall).toBeGreaterThanOrEqual(option?.height ?? Infinity);
        const atCenter = await page.evaluate(
            ({ x, y }) => document.elementFromPoint(x, y)?.id ?? '',
            { x: shown.x, y: shown.y }
        );
        expect(atCenter).toBe('shelflens-search');
        // Out past the clipping box's edge, below it or above it, where the box sits low
        // enough that more of the list fits above.
        const clip = await page.locator('.host-clip').boundingBox();
        expect(clip).not.toBeNull();
        if (clip) {
            const past = box.y + box.height > clip.y + clip.height || box.y < clip.y;
            expect(past, JSON.stringify({ box, clip })).toBe(true);
        }
    }
    // The list can be a scrolling region here, where the box sits low on the page, and
    // the rule for those wants a tab stop. The combobox contract keeps focus in the
    // box and keeps the active option in view from the arrow keys, which the rule
    // cannot see and the steps below prove, so that one rule is left out of this audit.
    await audit(page, ['scrollable-region-focusable']);
    for (let step = 0; step < 6; step += 1) await search.press('ArrowDown');
    // The option the arrows reached is in the list's view, scrolled to where the list scrolls.
    const active = listbox.locator('[aria-selected="true"]');
    await expect(active).toHaveCount(1);
    const inView = await active.evaluate((option) => {
        const view = option.closest('[role="listbox"]')?.parentElement ?? option;
        const [shown, list] = [option.getBoundingClientRect(), view.getBoundingClientRect()];
        return shown.top >= list.top - 1 && shown.bottom <= list.bottom + 1;
    });
    expect(inView).toBe(true);

    // Typed again, so nothing is highlighted, and Enter searches what was typed.
    await search.fill('');
    await search.fill('boot');
    await expect(listbox).toBeVisible();
    await search.press('Enter');
    await expect(page).toHaveURL(/\/\?q=boot/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for');
});

test('opens the list above a box set low, where more of it fits, and keeps it there as it narrows', async ({
    page,
    isMobile,
}) => {
    // Only on a phone does the demo's box sit low enough that a suggestion or more shows above.
    test.skip(!isMobile, 'the box sits low with a suggestion more of room above only on a phone');
    await page.goto('/widget/');
    await page.mouse.move(0, 0);
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('boot');
    const listbox = page.getByRole('listbox', { name: 'Suggestions' });
    await expect(listbox.getByRole('option').first()).toBeVisible();
    /** Where the list is, and the room either side of the box, less the gap and the edge kept. */
    const place = () =>
        listbox.evaluate((list) => {
            const frame = list.closest('[popover]');
            const root = list.getRootNode();
            const field =
                root instanceof ShadowRoot || root instanceof Document
                    ? root.querySelector('[role="combobox"]')
                    : null;
            if (!(frame instanceof HTMLElement) || !field) throw new Error('no popover or box');
            const box = field.getBoundingClientRect();
            const shown = frame.getBoundingClientRect();
            const kept = 4 + 12;
            return {
                below: innerHeight - box.bottom - kept,
                above: box.top - kept,
                needs: frame.scrollHeight + frame.offsetHeight - frame.clientHeight,
                bottom: shown.bottom,
                boxTop: box.top,
                tall: shown.height,
                options: list.querySelectorAll('[role="option"]').length,
            };
        });
    // Settled once the suggestions have arrived and the list has been placed for them.
    await expect.poll(async () => (await place()).options).toBe(6);
    await expect
        .poll(async () => {
            const at = await place();
            return at.bottom <= at.boxTop;
        })
        .toBe(true);
    const at = await place();
    // The case the rule is for: room under the box, but less than the list needs, and more
    // above it, so a list opened below would show only part of itself.
    expect(at.below, JSON.stringify(at)).toBeGreaterThan(0);
    expect(at.below, JSON.stringify(at)).toBeLessThan(at.needs);
    expect(at.above, JSON.stringify(at)).toBeGreaterThan(at.below);
    // Above the box, and the whole list shows, with no scrolling inside it.
    expect(at.tall, JSON.stringify(at)).toBeGreaterThanOrEqual(at.needs - 1);

    // Narrowed to one suggestion, which would fit below, the list stays where it opened rather
    // than jumping to the other side of the box.
    await search.fill('alder field summit hiking boot 2');
    await expect.poll(async () => (await place()).options).toBe(1);
    const narrowed = await place();
    expect(narrowed.needs, JSON.stringify(narrowed)).toBeLessThan(narrowed.below);
    expect(narrowed.bottom, JSON.stringify(narrowed)).toBeLessThanOrEqual(narrowed.boxTop);
});

test('says the search box is loading until it arrives', async ({ page }) => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
        release = resolve;
    });
    await page.route('**/widget.js', async (route) => {
        await held;
        await route.continue();
    });
    await page.goto('/widget/');
    await expect(page.getByText('Loading the search box.')).toBeVisible();
    release();
    await expect(page.getByRole('combobox')).toBeVisible();
    await expect(page.getByText('Loading the search box.')).toBeHidden();
});

test('marks the option the arrows reach with an outline in the system’s highlight in forced colors', async ({
    page,
}) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/widget/');
    await page.mouse.move(0, 0);
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('boot');
    await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
    await search.press('ArrowDown');
    await expectActiveOutlined(page);
});

/*
 * The widget's text is the reader's own default size, as a browser's settings set it, and not the
 * host page's, whose root may be any size. Its controls are sized from that text, so on a host
 * with a small root each stays big enough to take a finger or a pointer.
 */
test('follows the reader’s own text size, and keeps its controls a target’s size on a host with a small root', async ({
    page,
}) => {
    await page.addInitScript(() => {
        localStorage.setItem('shelflens.recent', JSON.stringify(['boots', 'rain jacket']));
    });
    await page.goto('/widget/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    const textOf = () => search.evaluate((el) => getComputedStyle(el).fontSize);
    await setTextSize(page, 1.25);
    await expect.poll(textOf).toBe('20px');

    await setTextSize(page, 1);
    await page.evaluate(() => {
        document.documentElement.style.fontSize = '10px';
    });
    await expect.poll(textOf).toBe('16px');
    // The box, the recent searches it offers before anything is typed, and the way to clear them.
    await page.mouse.move(0, 0);
    await search.focus();
    const listbox = page.getByRole('listbox', { name: 'Recent searches' });
    await expect(listbox.getByRole('option')).toHaveCount(2);
    const controls = [
        search,
        page.getByRole('button', { name: 'Clear recent searches' }),
        ...(await listbox.getByRole('option').all()),
    ];
    for (const control of controls) {
        const box = await control.boundingBox();
        const said = `${await control.evaluate((el) => el.outerHTML.slice(0, 80))}: ${JSON.stringify(box)}`;
        expect(box?.width ?? 0, said).toBeGreaterThanOrEqual(24);
        expect(box?.height ?? 0, said).toBeGreaterThanOrEqual(24);
    }
});

/*
 * The widget's Clear button is the kit's small text button, whose padding above and below its words
 * and least width the frame sets in em, so a host's root size, smaller or larger than the usual
 * 16px, leaves the button the size it is on a host that keeps the usual.
 */
test('keeps its Clear button’s size on a host whose root is not 16px', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('shelflens.recent', JSON.stringify(['boots', 'rain jacket']));
    });
    await page.goto('/widget/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    await page.mouse.move(0, 0);
    await search.focus();
    const clear = page.getByRole('button', { name: 'Clear recent searches' });
    await expect(clear).toBeVisible();
    const sizeAt = async (root: string) => {
        await page.evaluate((size) => {
            document.documentElement.style.fontSize = size;
        }, root);
        return clear.evaluate((button) => {
            const { width, height } = button.getBoundingClientRect();
            const style = getComputedStyle(button);
            return {
                width,
                height,
                paddingBlock: `${style.paddingTop} ${style.paddingBottom}`,
                minWidth: style.minWidth,
            };
        });
    };
    const usual = await sizeAt('16px');
    expect(await sizeAt('10px')).toEqual(usual);
    expect(await sizeAt('24px')).toEqual(usual);
});

/*
 * A reader whose default text is smaller than usual still gets a field at 16px, the size below
 * which a phone zooms a field it is tapped in, as every field in the store keeps.
 */
test('keeps its field at 16px for a reader whose default text is smaller', async ({ page }) => {
    await page.goto('/widget/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    await setTextSize(page, 13 / 16);
    await expect.poll(() => search.evaluate((el) => getComputedStyle(el).fontSize)).toBe('16px');
});
