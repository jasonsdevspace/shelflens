import type { Locator, Page } from '@playwright/test';

import { answers, expect, holdAnswers, setTextSize, settle, test } from './support.js';

/*
 * What a change to a rule says when it goes wrong, on the screen where the button was pressed. The
 * form is taller than each of these screens, and its buttons are at its end.
 */

const SCREENS = [
    { width: 1280, height: 900, text: 1, room: true },
    { width: 390, height: 844, text: 1, room: true },
    // Too small for the message and the buttons together, so the message is what has to show.
    { width: 320, height: 640, text: 2, room: false },
];

/** The rules, beside the results where there is a column for them and in a drawer where not. */
const openPanel = async (page: Page, wide: boolean): Promise<Locator> => {
    if (wide) return page.getByRole('complementary', { name: 'Rules' });
    await page.getByRole('button', { name: 'Edit rules' }).click();
    const drawer = page.getByRole('dialog', { name: 'Rules' });
    await expect(drawer).toBeVisible();
    await settle(page);
    return drawer;
};

/** Closes the rules and opens them again, with every request for them failing from there on. */
const loseTheRules = async (page: Page, panel: Locator, wide: boolean) => {
    if (!wide) await panel.getByRole('button', { name: 'Show the results' }).click();
    const rules = page.getByRole('button', { name: 'Rules', exact: true });
    await rules.click();
    await answers(page, 'fail');
    await rules.click();
    await openPanel(page, wide);
    await expect(panel.getByText('The rules could not be loaded.')).toBeAttached();
};

/** How far each part reaches past the top of the screen, and past its end or the drawer's foot. */
const past = (part: Locator) =>
    part.evaluate((element) => {
        const foot = element.closest('dialog')?.querySelector('.dk-dialog-actions');
        const end = foot ? foot.getBoundingClientRect().top : window.innerHeight;
        const { top, bottom } = element.getBoundingClientRect();
        return {
            above: Math.max(0, Math.round(-top)),
            below: Math.max(0, Math.round(bottom - end)),
        };
    });

const FAILURES = [
    { what: 'a save the store refused', press: 'Save rule', unread: false },
    { what: 'a removal the store refused', press: 'Remove rule', unread: false },
    { what: 'a save over rules that never loaded', press: 'Save rule', unread: true },
];

for (const { what, press, unread } of FAILURES) {
    for (const { width, height, text, room } of SCREENS) {
        test(`${what} says so beside the button, at ${width} by ${height} with text at ${text} times its size`, async ({
            page,
        }) => {
            const wide = width >= 1280;
            await holdAnswers(page, 'rules');
            await page.setViewportSize({ width, height });
            await setTextSize(page, text);
            await page.goto('/?q=sweater&explain=1&rules=1');
            await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
            const panel = await openPanel(page, wide);
            await panel.getByRole('button', { name: /^Autumn knits/ }).click();
            if (unread) await loseTheRules(page, panel, wide);
            await answers(page, 'fail');

            const pressed = panel.getByRole('button', { name: press });
            await pressed.click();
            const message = panel.locator('form .dk-callout-danger');
            await expect(message.getByRole('alert')).toContainText(
                unread
                    ? 'Nothing was saved. The rules have not loaded.'
                    : 'The rules could not be saved. Try again.'
            );
            await settle(page);
            await expect(pressed).toBeFocused();
            expect(await past(message)).toEqual({ above: 0, below: 0 });
            if (room) expect(await past(pressed)).toEqual({ above: 0, below: 0 });
            if (!unread) return;

            // The way to try again is there with it, and a second failure is said in the same place.
            await message.getByRole('button', { name: 'Try again' }).click();
            await expect(panel.getByRole('button', { name: 'Save rule' })).toBeFocused();
            await expect(message.getByRole('alert')).toContainText('Nothing was saved.');
            await settle(page);
            expect(await past(message)).toEqual({ above: 0, below: 0 });
        });
    }
}

/** Opens the sweaters' rule at a size, with the rules answering until a test says otherwise. */
const openRule = async (page: Page, width: number, height: number) => {
    await holdAnswers(page, 'rules');
    await page.setViewportSize({ width, height });
    await page.goto('/?q=sweater&explain=1&rules=1');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    const panel = await openPanel(page, width >= 1280);
    await panel.getByRole('button', { name: /^Autumn knits/ }).click();
    return panel;
};

test('shows the message and the button where the rules only just fit beside the results', async ({
    page,
}) => {
    const panel = await openRule(page, 1280, 1400);
    const column = page.locator('.results-side');
    await expect(column).toHaveClass(/is-pinned/);
    // As tall as the column and its room, so any message makes it too tall to stay in view.
    const tall = await column.evaluate((side) => {
        const room = parseFloat(getComputedStyle(side).scrollMarginTop) || 0;
        return side.getBoundingClientRect().height + 2 * room;
    });
    await page.setViewportSize({ width: 1280, height: Math.ceil(tall) + 1 });
    await settle(page);
    await expect(column).toHaveClass(/is-pinned/);
    await answers(page, 'fail');
    const save = panel.getByRole('button', { name: 'Save rule' });
    await save.click();
    const message = panel.locator('form .dk-callout-danger');
    await expect(message.getByRole('alert')).toContainText('The rules could not be saved.');
    await expect(column).not.toHaveClass(/is-pinned/);
    await expect.poll(() => past(message)).toEqual({ above: 0, below: 0 });
    await expect.poll(() => past(save)).toEqual({ above: 0, below: 0 });
});

test('leaves the page where it is for a visitor who went back to a field before the answer', async ({
    page,
}) => {
    const panel = await openRule(page, 390, 844);
    await answers(page, 'wait');
    await panel.getByRole('button', { name: 'Save rule' }).click();
    const name = panel.getByRole('textbox', { name: 'Name', exact: true });
    await name.fill('Autumn');
    await settle(page);
    const top = () => name.evaluate((field) => Math.round(field.getBoundingClientRect().top));
    const before = await top();
    await answers(page, 'fail');
    await expect(panel.locator('form .dk-callout-danger').getByRole('alert')).toContainText(
        'The rules could not be saved.'
    );
    await settle(page);
    expect(await top()).toBe(before);
});

test('leaves the page where it is for a visitor who went on to the results before the answer', async ({
    page,
}) => {
    const panel = await openRule(page, 1280, 900);
    const message = panel.locator('form .dk-callout-danger');
    const save = panel.getByRole('button', { name: 'Save rule' });
    const scrolled = () => page.evaluate(() => Math.round(window.scrollY));

    await answers(page, 'wait');
    await save.click();
    await page.getByRole('combobox', { name: 'Sort by' }).focus();
    await settle(page);
    const before = await scrolled();
    await answers(page, 'fail');
    await expect(message.getByRole('alert')).toContainText('The rules could not be saved.');
    await settle(page);
    expect(await scrolled()).toBe(before);
});

test('shows a failure that came while the drawer was closed once it opens again', async ({
    page,
}) => {
    const panel = await openRule(page, 390, 844);
    await answers(page, 'wait');
    await panel.getByRole('button', { name: 'Save rule' }).click();
    await panel.getByRole('button', { name: 'Show the results' }).click();
    await expect(panel).toBeHidden();
    await answers(page, 'fail');
    const message = page.locator('.rules-form .dk-callout-danger');
    await expect(message).toContainText('The rules could not be saved.');
    await openPanel(page, false);
    await expect.poll(() => past(message)).toEqual({ above: 0, below: 0 });
});
