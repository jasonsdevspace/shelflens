import { expect, type Page, settle, test } from './support.js';

/*
 * A second design restyles the store by setting the design kit's tokens on a container of its own,
 * so every token it sets has to reach the pieces inside that container and nothing outside it. A
 * value worked out once at the root, or one the store's sheet writes out rather than reading from a
 * token, would leave a piece half restyled. Here the masthead and the page's main column each take
 * a second set of tokens and wear the design kit's look, and each piece is measured against them in
 * both themes, while the strip, the footer and the body around them keep the first design's.
 */

type Theme = 'light' | 'dark';

/** A token's value as the container sets it, and as a piece draws it in each theme. */
interface Second {
    readonly set: string;
    readonly drawn: Readonly<Record<Theme, string>>;
}

/** A color the container sets in both themes at once, as the kit's roles are set. */
const color = (light: string, dark: string): Second => ({
    set: `light-dark(${light}, ${dark})`,
    drawn: { light, dark },
});

/** A value the same in both themes, as the piece draws it. */
const same = (set: string, drawn: string): Second => ({
    set,
    drawn: { light: drawn, dark: drawn },
});

/**
 * The tokens a second design would set: its palette, its face and type scale, and its steps of
 * space and corners. Each differs from the first design's in both themes, so a piece that keeps the
 * first design's value fails.
 */
const SECOND = {
    '--dk-bg': color('rgb(253, 248, 240)', 'rgb(28, 24, 20)'),
    '--dk-fg': color('rgb(40, 30, 20)', 'rgb(245, 236, 222)'),
    '--dk-muted': color('rgb(110, 90, 70)', 'rgb(180, 165, 145)'),
    '--dk-line': color('rgb(220, 205, 185)', 'rgb(70, 60, 50)'),
    '--dk-control': color('rgb(140, 120, 100)', 'rgb(130, 115, 100)'),
    '--dk-accent': color('rgb(150, 60, 20)', 'rgb(240, 160, 110)'),
    '--dk-highlight': color('rgb(250, 235, 215)', 'rgb(60, 40, 25)'),
    '--dk-font-sans': same('Georgia, serif', 'Georgia, serif'),
    '--dk-text-small': same('0.8125rem', '13px'),
    '--dk-text-caption': same('0.75rem', '12px'),
    '--dk-weight-medium': same('600', '600'),
    '--dk-weight-strong': same('700', '700'),
    '--dk-space-1': same('0.1875rem', '3px'),
    '--dk-space-2': same('0.375rem', '6px'),
    '--dk-space-3': same('0.625rem', '10px'),
    '--dk-space-4': same('1.25rem', '20px'),
    '--dk-radius-small': same('0.125rem', '2px'),
    '--dk-radius': same('0.625rem', '10px'),
    '--dk-radius-large': same('0.75rem', '12px'),
    '--dk-field-inline': same('1rem', '16px'),
    '--dk-field-height': same('2.75rem', '44px'),
} as const satisfies Record<string, Second>;

type Token = keyof typeof SECOND;

/** What a piece reads a token into, and the state it is drawn in, where that is not at rest. */
interface Read {
    readonly token: Token;
    readonly property: string;
    /** The part of the piece that draws it, where that is not the piece itself. */
    readonly part?: string;
    /**
     * At rest unless named: pointed at, focused, open on a word typed into the search box, or open
     * on the searches made before, which the results page's own search counts as.
     */
    readonly state?: 'hover' | 'focus' | 'typed' | 'recent';
}

/** The pieces inside the containers, each the first of its kind, and what each reads. */
const PIECES: readonly { readonly name: string; readonly at: string; readonly reads: Read[] }[] = [
    {
        name: 'the result card',
        at: 'role=list[name="Products"] >> role=link',
        reads: [
            { token: '--dk-fg', property: 'color' },
            { token: '--dk-font-sans', property: 'font-family' },
            { token: '--dk-line', property: 'border-top-color' },
            { token: '--dk-radius-large', property: 'border-top-left-radius' },
            { token: '--dk-space-3', property: 'padding-top' },
            { token: '--dk-space-3', property: 'column-gap' },
            { token: '--dk-weight-medium', property: 'font-weight', part: '.dk-row-title' },
            { token: '--dk-text-small', property: 'font-size', part: '.dk-row-detail' },
            { token: '--dk-muted', property: 'color', part: '.dk-row-detail' },
            { token: '--dk-accent', property: 'outline-color', state: 'focus' },
        ],
    },
    {
        // The second facet, since the first stands on no line and no room above it.
        name: 'a facet',
        at: '.facet >> nth=1',
        reads: [
            { token: '--dk-line', property: 'border-top-color' },
            { token: '--dk-space-4', property: 'padding-top' },
            { token: '--dk-space-1', property: 'row-gap' },
            { token: '--dk-text-small', property: 'font-size', part: '.facet-title' },
            { token: '--dk-weight-strong', property: 'font-weight', part: '.facet-title' },
            { token: '--dk-fg', property: 'color', part: '.facet-option' },
            { token: '--dk-font-sans', property: 'font-family', part: '.facet-option' },
            { token: '--dk-text-small', property: 'font-size', part: '.facet-option' },
            { token: '--dk-space-2', property: 'padding-left', part: '.facet-option' },
            { token: '--dk-space-2', property: 'column-gap', part: '.facet-option' },
            {
                token: '--dk-radius-small',
                property: 'border-top-left-radius',
                part: '.facet-option',
            },
            { token: '--dk-accent', property: 'accent-color', part: 'input' },
            { token: '--dk-muted', property: 'color', part: '.hint' },
            { token: '--dk-text-caption', property: 'font-size', part: '.hint' },
            {
                token: '--dk-highlight',
                property: 'background-color',
                part: '.facet-option',
                state: 'hover',
            },
        ],
    },
    {
        name: 'the search box',
        at: '.searchbox-input',
        reads: [
            { token: '--dk-bg', property: 'background-color' },
            { token: '--dk-fg', property: 'color' },
            { token: '--dk-control', property: 'border-top-color' },
            { token: '--dk-font-sans', property: 'font-family' },
            { token: '--dk-radius', property: 'border-top-left-radius' },
            { token: '--dk-space-1', property: 'padding-top' },
            { token: '--dk-field-inline', property: 'padding-left' },
            { token: '--dk-field-height', property: 'min-height' },
            { token: '--dk-accent', property: 'outline-color', state: 'focus' },
        ],
    },
    {
        name: "the search box's list",
        at: '.searchbox-popover',
        reads: [
            { token: '--dk-bg', property: 'background-color', state: 'typed' },
            { token: '--dk-line', property: 'border-top-color', state: 'typed' },
            { token: '--dk-radius-large', property: 'border-top-left-radius', state: 'typed' },
            { token: '--dk-space-1', property: 'padding-top', state: 'typed' },
            {
                token: '--dk-space-2',
                property: 'padding-top',
                part: '.searchbox-option',
                state: 'typed',
            },
            {
                token: '--dk-space-3',
                property: 'column-gap',
                part: '.searchbox-option',
                state: 'typed',
            },
            {
                token: '--dk-space-3',
                property: 'padding-left',
                part: '.searchbox-option',
                state: 'typed',
            },
            {
                token: '--dk-space-3',
                property: 'column-gap',
                part: '.searchbox-head',
                state: 'recent',
            },
            {
                token: '--dk-muted',
                property: 'color',
                part: '.searchbox-head .dk-eyebrow',
                state: 'recent',
            },
            {
                token: '--dk-text-caption',
                property: 'font-size',
                part: '.searchbox-head .dk-eyebrow',
                state: 'recent',
            },
            {
                token: '--dk-accent',
                property: 'color',
                part: '.searchbox-head .dk-button',
                state: 'recent',
            },
            {
                token: '--dk-text-small',
                property: 'font-size',
                part: '.searchbox-head .dk-button',
                state: 'recent',
            },
        ],
    },
];

/** The containers the second design's tokens are set on. */
const CONTAINERS = ['.masthead', 'main.content'];

/** What around the containers is measured, each as the first design draws it. */
const OUTSIDE = ['body', '.dk-strip', '.dk-footer'];

/** What is read around the containers: every token set, and what each part draws from them. */
const OUTSIDE_PROPERTIES = [
    ...Object.keys(SECOND),
    'color',
    'background-color',
    'font-family',
    'font-size',
    'padding-left',
    'border-top-color',
];

/** A store's results with their facets, in the theme given, settled. */
const openResults = async (page: Page, theme: Theme) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('/?q=jacket');
    await page.getByRole('complementary', { name: 'Filters' }).waitFor();
    await page.getByRole('combobox', { name: 'Search the store' }).waitFor();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await settle(page);
};

/**
 * Sets the second design's tokens on each container, each color in both themes at once, and puts
 * the kit's look on it, so the text it holds and the values the kit works out from the tokens
 * follow them, as the body's follow the page's. Set on the element rather than in a sheet, since
 * the page's policy refuses a style sheet written into it.
 */
const setSecond = (page: Page) =>
    page.evaluate(
        ({ containers, tokens }) => {
            for (const selector of containers) {
                const container = document.querySelector<HTMLElement>(selector);
                if (!container) throw new Error(`expected ${selector}`);
                for (const [name, value] of tokens) container.style.setProperty(name, value);
                container.classList.add('dk-look');
            }
        },
        {
            containers: CONTAINERS,
            tokens: Object.entries(SECOND).map(([name, { set }]) => [name, set] as const),
        }
    );

/** What each part around the containers draws, by part and property. */
const outside = (page: Page) =>
    page.evaluate(
        ({ parts, properties }) =>
            parts.flatMap((selector) => {
                const part = document.querySelector(selector);
                if (!part) throw new Error(`expected ${selector}`);
                const style = getComputedStyle(part);
                return properties.map(
                    (property) => `${selector} ${property}: ${style.getPropertyValue(property)}`
                );
            }),
        { parts: OUTSIDE, properties: OUTSIDE_PROPERTIES }
    );

for (const theme of ['light', 'dark'] as const) {
    for (const { name, at, reads } of PIECES) {
        for (const { token, property, part, state } of reads) {
            const where = part ? `${name}'s ${part}` : name;
            const drawn = SECOND[token].drawn[theme];
            test(`${where} takes ${token} in its ${property} from a container, in the ${theme} theme`, async ({
                page,
            }) => {
                await openResults(page, theme);
                const piece = page.locator(at).first();
                const target = part ? piece.locator(part).first() : piece;
                if (state === 'hover') await target.hover();
                if (state === 'focus') await target.focus();
                const search = page.getByRole('combobox', { name: 'Search the store' });
                if (state === 'typed') await search.fill('jack');
                if (state === 'recent') {
                    await search.fill('');
                    await search.click();
                }
                if (state === 'typed' || state === 'recent') await target.waitFor();
                const drawnNow = () =>
                    target.evaluate(
                        (element, read) => getComputedStyle(element).getPropertyValue(read),
                        property
                    );
                // The first design draws something else, so a piece that keeps it fails.
                expect(await drawnNow(), `the first design's ${property}`).not.toBe(drawn);
                await setSecond(page);
                await expect(target).toHaveCSS(property, drawn);
            });
        }
    }

    /*
     * The masthead lines its content up with the column by design-kit's band sides, which stand a
     * side step in from the column's edge. The step follows --dk-space-4 up to 16 pixels and holds
     * there, so a container that sets a smaller one moves the masthead's sides by the change, and
     * one that sets a larger one, as the second design does, leaves them.
     */
    test(`the masthead that holds the search box takes --dk-space-4 in its sides from a container, up to 16 pixels, in the ${theme} theme`, async ({
        page,
    }) => {
        await openResults(page, theme);
        const masthead = page.locator('.masthead');
        const side = () =>
            masthead.evaluate((element) => parseFloat(getComputedStyle(element).paddingLeft));
        const first = await side();
        await setSecond(page);
        expect(await side()).toBeCloseTo(first);
        await masthead.evaluate((element) => {
            const container = element.closest<HTMLElement>('.dk-look');
            if (!container) throw new Error('expected a container round the masthead');
            container.style.setProperty('--dk-space-4', '0.75rem');
        });
        // The first design's step is 16 pixels at the usual text size, and this one is 12.
        expect(await side()).toBeCloseTo(first - 4);
    });

    test(`the strip, the footer and the body keep the first design's values, in the ${theme} theme`, async ({
        page,
    }) => {
        await openResults(page, theme);
        const before = await outside(page);
        await setSecond(page);
        // The containers did take the second design's tokens.
        expect(
            await page
                .locator('main.content')
                .evaluate((element) => getComputedStyle(element).getPropertyValue('--dk-line'))
        ).toBe(SECOND['--dk-line'].set);
        expect(await outside(page)).toEqual(before);
    });
}
