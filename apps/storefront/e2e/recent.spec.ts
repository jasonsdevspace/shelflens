import { expect, setTextSize, settle, test } from './support.js';

/* The searches made before, listed under the empty search box, wherever a box lists them. */

for (const { where, address } of [
    { where: 'in the store', address: '/' },
    { where: 'in the store as another brand', address: '/jasonby/' },
    { where: 'on another site’s page', address: '/widget/' },
]) {
    test(`keeps the word on the clear button whole on a phone, ${where}`, async ({ page }) => {
        await page.addInitScript(() => {
            localStorage.setItem('shelflens.recent', JSON.stringify(['boots', 'boot socks']));
        });
        for (const width of [320, 390]) {
            for (const size of [1, 1.5, 2]) {
                await test.step(`${width} pixels wide, text at ${size} times its size`, async () => {
                    await page.setViewportSize({ width, height: 640 });
                    await setTextSize(page, size);
                    await page.goto(address);
                    await page.getByRole('combobox', { name: 'Search the store' }).focus();
                    const clear = page.getByRole('button', { name: 'Clear recent searches' });
                    await expect(clear).toBeVisible();
                    await settle(page);
                    const drawn = await clear.evaluate((button) => {
                        const word = document.createRange();
                        // The text alone, since a range over an element measures its box as well.
                        word.selectNodeContents(button.querySelector('.dk-button-label') ?? button);
                        const popover = button.closest('.searchbox-popover');
                        return {
                            lines: new Set(
                                [...word.getClientRects()].map(({ top }) => Math.round(top))
                            ).size,
                            past: popover ? popover.scrollWidth - popover.clientWidth : undefined,
                        };
                    });
                    expect(drawn).toEqual({ lines: 1, past: 0 });
                });
            }
        }
    });
}
