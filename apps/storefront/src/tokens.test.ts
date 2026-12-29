// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { NARROW, STRIP_NARROW, TOUR_SHEET } from './app/useMediaQuery.js';

/*
 * The design's values are named in the design kit's tokens and in the
 * store's tokens.css over them, which the widget loads into its shadow root
 * too, and every sheet the store's pages and the widget use refers to them
 * by name. The widget's host pages have a sheet of
 * their own, written to look like someone else's site, which is why it is
 * not one of these.
 */

/**
 * The sheets that hold the values, Jasonby's, the tints of the guide's drawing and the widget's
 * light colors among them, the one that says where Jasonby's face is, which cannot take a token, and
 * the host pages' own, which are no store sheet.
 */
const NOT_STORE_SHEETS = new Set([
    'tokens.css',
    'jasonby/tokens.css',
    'jasonby/font.css',
    'customize/tokens.css',
    'widget/light-colors.css',
    'widget/host.css',
]);

/** Every other sheet under src, so a sheet split off is read without being listed. */
const SHEETS = readdirSync(__dirname, { recursive: true, encoding: 'utf8' })
    .map((path) => path.split(sep).join('/'))
    .filter((path) => path.endsWith('.css') && !NOT_STORE_SHEETS.has(path))
    .sort();

/** The search box, whose sizes follow its own text, since it lives on other people's pages too. */
const RELATIVE = 'search/searchbox.css';

/** A sheet's text with its comments left out. */
const sheet = (name: string) =>
    readFileSync(join(__dirname, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** design-kit's properties for a page's own title, which nothing sets until a page does. */
const TITLE_PROPERTIES = /^var\(--dk-(?:page-title-size|display-font|display-weight), (.+)\)$/;

/** A value as the store draws it, what a title's property falls back to where a page sets none. */
const whereUnset = (value: string) => TITLE_PROPERTIES.exec(value)?.[1] ?? value;

/** Each declaration of a property in the sheets, as the store draws it, with where it is. */
const declarations = (property: string) =>
    SHEETS.flatMap((at) =>
        [...sheet(at).matchAll(new RegExp(`(?<![-\\w])${property}:\\s*([^;{}]+);`, 'g'))].map(
            (match) => ({ at, value: whereUnset((match[1] ?? '').trim().replace(/\s+/g, ' ')) })
        )
    );

/** Every declaration of a property its pattern does not allow, or, in the search box, its relative one. */
const loose = (property: string, allowed: RegExp, relative?: RegExp) =>
    declarations(property)
        .filter(
            ({ at, value }) =>
                !(allowed.test(value) || (at === RELATIVE && relative?.test(value) === true))
        )
        .map(({ at, value }) => `${at}: ${property}: ${value}`);

/** The color names a sheet might reach for instead of a token. */
const NAMED =
    /(?<![-\w])(black|white|red|green|blue|gray|grey|silver|yellow|orange|purple|pink|brown|navy|teal|maroon|olive|lime|aqua|cyan|magenta|fuchsia|gold|beige|ivory|tan|crimson|indigo|violet|coral|salmon|khaki|plum|orchid)(?![-\w])/i;

/** Every way of writing a color by value. */
const BY_VALUE =
    /#[0-9a-f]{3,8}\b|(?<![-\w])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix|color)\(/gi;

/** The properties that take a color. */
const COLORED = [
    'color',
    'background',
    'background-color',
    'background-image',
    'border',
    'border-color',
    'border-top',
    'border-bottom',
    'border-left',
    'border-right',
    'outline',
    'outline-color',
    'fill',
    'stroke',
    'box-shadow',
    'accent-color',
    'text-decoration-color',
    'caret-color',
];

/** A sheet of values with its comments left out. */
const values = (path: string) => readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** The store's tokens, the widget's frame, and the kit's sheets, as the package ships them. */
const STORE_TOKENS = values(join(__dirname, 'tokens.css'));
const kitSheet = (name: string) =>
    values(createRequire(import.meta.url).resolve(`@jasonsdevspace/design-kit/${name}`));
const KIT_TOKENS = kitSheet('tokens.css');
const KIT_COMPONENTS = kitSheet('components.css');

/**
 * The declarations in each innermost rule whose selector is the one given, at whatever depth it
 * sits, inside a layer or a feature check included.
 */
const rulesFor = (css: string, selector: string): Map<string, string> =>
    new Map(
        [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
            .filter(([, head]) => (head ?? '').trim().replace(/\s+/g, ' ') === selector)
            .flatMap(([, , body]) =>
                [...(body ?? '').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
                    ([, name = '', value = '']) =>
                        [name, value.trim().replace(/\s+/g, ' ')] as const
                )
            )
    );

/** The widget's frame, as its own sheet sets it. */
const FRAME = rulesFor(values(join(__dirname, 'widget', 'widget.css')), '.shelflens');

/**
 * The kit's lengths the search box and the kit's pieces in it read, which the frame sets in em, at
 * the kit's own number, rather than taking the kit's rem, so in the widget the box's sizes follow
 * its own text and a host's root size never reaches them.
 */
const IN_EM = [
    '--dk-radius',
    '--dk-radius-large',
    '--dk-space-1',
    '--dk-space-2',
    '--dk-space-3',
    '--dk-field-inline',
    '--dk-field-height',
    '--dk-target',
    '--dk-target-small',
    '--dk-button-block',
    '--dk-text-caption',
    '--dk-text-small',
    '--dk-text-body',
];

/** The roles and names the store sets on its pages and on the widget's frame, in one rule. */
const PAGE = rulesFor(STORE_TOKENS, ':root, .shelflens');

/**
 * Every name the kit sets to a value on a widget's frame, in a rule that names dk-widget: its roles
 * and scale and the values it works out from them. A property a page sets, which the kit puts back
 * to `initial` there, is left out, since a read of it finds nothing set.
 */
const ON_WIDGET = new Map(
    [...KIT_TOKENS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, head]) => (head ?? '').includes('.dk-widget'))
        .flatMap(([, , body]) =>
            [...(body ?? '').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
                ([, name = '', value = '']) => [name, value.trim()] as const
            )
        )
        .filter(([, value]) => value !== 'initial')
);

/** The kit's classes the search box wears, in the store and in the widget. */
const WORN = [
    'dk-field',
    'dk-input',
    'dk-button',
    'dk-button-text',
    'dk-button-small',
    'dk-button-label',
    'dk-eyebrow',
    'dk-note',
];

/** The text of each rule in the kit's components whose selector names a class the box wears. */
const KIT_WORN = [...KIT_COMPONENTS.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, head]) => WORN.some((name) => new RegExp(`\\.${name}(?![\\w-])`).test(head ?? '')))
    .map(([, , body]) => body ?? '')
    .join('\n');

/**
 * The light half of each color set by scheme on the widget's frame, which a browser without
 * light-dark() takes instead, as the widget's light colors set them.
 */
const LIGHT_COLORS = rulesFor(values(join(__dirname, 'widget', 'light-colors.css')), '.shelflens');

/** Every custom property a sheet reads. */
const reads = (css: string) =>
    new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(([, name = '']) => name));

/**
 * A value as a browser without light-dark() takes it: its light-dark(), wherever it sits in the
 * value, replaced by the light half. Nothing where the value has none.
 */
const lightOf = (value: string): string | undefined => {
    const open = 'light-dark(';
    const at = value.indexOf(open);
    if (at < 0) return undefined;
    let depth = 0;
    let comma = -1;
    for (let i = at + open.length; i < value.length; i += 1) {
        const char = value[i];
        if (char === '(') depth += 1;
        else if (char === ')' && depth > 0) depth -= 1;
        else if (char === ',' && depth === 0 && comma < 0) comma = i;
        else if (char === ')') {
            if (comma < 0) return undefined;
            return (
                value.slice(0, at) +
                value.slice(at + open.length, comma).trim() +
                value.slice(i + 1)
            );
        }
    }
    return undefined;
};

/** A color role's light and dark values, from its light-dark(). */
const pair = (value: string): readonly [string, string] | undefined => {
    const found = /^light-dark\((#[\da-f]{6}), (#[\da-f]{6})\)$/i.exec(value);
    return found?.[1] && found[2] ? [found[1], found[2]] : undefined;
};

const luminance = (hex: string) => {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
        const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
        return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** The contrast WCAG defines between two colors. */
const contrast = (a: string, b: string) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
};

/**
 * The kit's own roles and scale, as its tokens declare them on the root, which the same rule sets
 * on a shadow root's host and on a widget's container.
 */
const PALETTE_KIT = rulesFor(KIT_TOKENS, ':where(:root, :host, .dk-widget)');

/** Jasonby's sheet of tokens. */
const JASONBY_TOKENS = values(join(__dirname, 'jasonby', 'tokens.css'));

/** Where the palettes keep the accent a row of tabs sets for itself, which no sheet names. */
const INDICATOR = 'the accent of a row of tabs';

/**
 * The palette of the design in a folder: design-kit's roles, the store's own over them and the
 * design's over both, in the order its page loads the sheets, with the accent of a row of tabs where
 * the design sets one.
 */
const paletteOf = (folder: string): ReadonlyMap<string, string> => {
    const sheet = values(join(__dirname, folder, 'tokens.css'));
    const tabs = rulesFor(sheet, '.dk-tabs').get('--dk-accent');
    return new Map([
        ...PALETTE_KIT,
        ...PAGE,
        ...rulesFor(sheet, ':root'),
        ...(tabs === undefined ? [] : ([[INDICATOR, tabs]] as const)),
    ]);
};

/** The palette each look draws, the store's own and each design's. */
const PALETTES: Readonly<Record<string, ReadonlyMap<string, string>>> = {
    'the store': new Map([...PALETTE_KIT, ...PAGE]),
    Jasonby: paletteOf('jasonby'),
};

const GROUNDS = ['bg', 'surface', 'raised'];
const TONES = ['highlight', 'success-bg', 'danger-bg'];

/**
 * The pairings design-kit holds its own palette to, at their ratios, so the store's colors pass
 * what design-kit's components drawn on them expect, and the stars of a rating at 3 to 1 on what a
 * card sits on and on its hover. The focus ring is held to 3 to 1 on each ground a control sits on,
 * and the line under the current category on each a row of tabs does. Every look is held to all of
 * them.
 */
const PAIRS: readonly (readonly [string, string, number])[] = [
    ...GROUNDS.flatMap((ground): (readonly [string, string, number])[] => [
        ...['fg', 'muted', 'accent', 'success', 'danger'].map(
            (front) => [front, ground, 4.5] as const
        ),
        ['control', ground, 3],
        ['focus', ground, 3],
        ['indicator', ground, 3],
    ]),
    ['on-accent', 'accent', 4.5],
    ...TONES.flatMap((ground) => [
        ['fg', ground, 4.5] as const,
        ['muted', ground, 4.5] as const,
        ['accent', ground, 4.5] as const,
        ['control', ground, 3] as const,
        ['focus', ground, 3] as const,
    ]),
    ['success', 'success-bg', 4.5],
    ['danger', 'danger-bg', 4.5],
    ...['bg', 'raised', 'highlight'].map((ground) => ['rating', ground, 3] as const),
];

/** The property each role in the pairings is read from, the kit's own roles under its prefix. */
const OWN_NAMES: Readonly<Record<string, string>> = {
    rating: '--rating',
    indicator: INDICATOR,
};
const valueOf = (palette: ReadonlyMap<string, string>, role: string): string =>
    palette.get(OWN_NAMES[role] ?? `--dk-${role}`) ??
    // design-kit draws the ring and the current tab's line in the accent where a page sets neither.
    (role === 'focus' || role === 'indicator' ? valueOf(palette, 'accent') : '');

describe('the design tokens', () => {
    it('read every store sheet, the ones split off included', () => {
        expect(SHEETS).toEqual(
            expect.arrayContaining(['styles.css', 'widget/page.css', 'jasonby/page.css'])
        );
    });

    it('write the palette once, so no sheet writes a color of its own', () => {
        const byValue = SHEETS.flatMap((at) =>
            [...sheet(at).matchAll(BY_VALUE)].map((match) => `${at}: ${match[0]}`)
        );
        const named = COLORED.flatMap((property) =>
            declarations(property)
                .filter(({ value }) => NAMED.test(value))
                .map(({ at, value }) => `${at}: ${property}: ${value}`)
        );
        expect([...byValue, ...named]).toEqual([]);
    });

    it("sets the store's own colors on the widget's frame by the rule that sets them on its pages", () => {
        const own = [...PAGE].filter(([, value]) => value.startsWith('light-dark('));
        expect(own.length).toBeGreaterThan(0);
        // The frame repeats none of them, so the widget cannot draw a color the pages do not.
        expect(own.filter(([name]) => FRAME.has(name))).toEqual([]);
    });

    it("gives a browser without light-dark() the light half of every color set by scheme on the widget's frame", () => {
        // What the frame draws by scheme: the kit's roles, with the store's set over them.
        const byScheme = new Map(
            [...ON_WIDGET, ...PAGE].filter(([, value]) => value.includes('light-dark('))
        );
        expect(byScheme.size).toBeGreaterThan(0);
        expect([...LIGHT_COLORS.keys()].sort()).toEqual([...byScheme.keys()].sort());
        for (const [name, value] of byScheme) {
            expect(LIGHT_COLORS.get(name), name).toBe(lightOf(value));
        }
    });

    it("gives the widget's frame every name the widget reads, so a host's never reach it", () => {
        const read = [
            ...reads(sheet('search/searchbox.css')),
            ...reads(sheet('widget/widget.css')),
        ];
        expect(ON_WIDGET.size).toBeGreaterThan(0);
        expect(
            read.filter((name) => !FRAME.has(name) && !PAGE.has(name) && !ON_WIDGET.has(name))
        ).toEqual([]);
    });

    it("sets the kit's lengths the search box reads in em, each at the kit's own number", () => {
        const searchBox = new Set([...reads(sheet('search/searchbox.css')), ...reads(KIT_WORN)]);
        for (const name of IN_EM) {
            // The search box or a kit rule for a class it wears reads each, so one the box no longer
            // needs fails here.
            expect(searchBox.has(name), name).toBe(true);
            const kit = PALETTE_KIT.get(name) ?? '';
            expect(kit, name).toMatch(/^[\d.]+rem$/);
            expect(FRAME.get(name), name).toBe(kit.replace(/rem$/, 'em'));
        }
        // Every length the frame sets is one of these, so none is set in a unit of its own.
        expect([...FRAME.keys()].filter((name) => !IN_EM.includes(name))).toEqual([]);
    });

    for (const [look, palette] of Object.entries(PALETTES)) {
        for (const [theme, side] of [
            ['light', 0],
            ['dark', 1],
        ] as const) {
            it(`holds every pairing design-kit measures to its ratio for ${look} in the ${theme} theme`, () => {
                const short = PAIRS.flatMap(([front, back, ratio]) => {
                    const [a, b] = [pair(valueOf(palette, front)), pair(valueOf(palette, back))];
                    if (!a || !b) return [`${front} on ${back}: not a light-dark() of two colors`];
                    const measured = contrast(a[side], b[side]);
                    return measured < ratio
                        ? [`${front} on ${back}: ${measured.toFixed(2)}, needs ${String(ratio)}`]
                        : [];
                });
                expect(short).toEqual([]);
            });
        }
    }

    it('holds the bar of designs to its ratios, in its one set of colors over every design', () => {
        const bar = rulesFor(STORE_TOKENS, '.designs');
        const short = (
            [
                // The label and the current design, then the words of a design to switch to.
                ['fg', 'surface', 4.5],
                ['on-accent', 'accent', 4.5],
                // The fill of a design to switch to, the edge of the current one and the ring.
                ['accent', 'surface', 3],
                ['control', 'surface', 3],
                ['focus', 'surface', 3],
            ] as const
        ).flatMap(([front, back, ratio]) => {
            const [a = '', b = ''] = [bar.get(`--dk-${front}`), bar.get(`--dk-${back}`)];
            const measured = contrast(a, b);
            return measured >= ratio ? [] : [`${front} on ${back}: ${measured.toFixed(2)}`];
        });
        expect(short).toEqual([]);
        // The current design has no fill of its own, so its words stand on the bar's.
        expect(bar.get('--dk-highlight')).toBe('transparent');
        // Named for the bar's ground in and out of a band set apart, so nothing of a design's shows.
        expect(bar.get('--dk-bg')).toBe(bar.get('--dk-surface'));
    });

    it("sets Jasonby's look in tokens on the root and on design-kit's own pieces, and in nothing else", () => {
        const rules = [...JASONBY_TOKENS.matchAll(/([^{};]+)\{([^{}]*)\}/g)].map(
            ([, head = '', body = '']) => ({ on: head.trim(), body })
        );
        // A rule on a class of the store's would break in silence as a component renames it.
        expect([...new Set(rules.map(({ on }) => on))]).toEqual([
            ':root',
            '.dk-tabs',
            '.dk-row-picture',
        ]);
        // A name that design-kit, the store and this page's own sheet all leave unread would change
        // nothing the page draws.
        const known = new Set([
            ...[...KIT_TOKENS.matchAll(/(--dk-[\w-]+):/g)].map(([, name = '']) => name),
            ...reads(KIT_COMPONENTS),
            ...PAGE.keys(),
            ...reads(sheet('jasonby/page.css')),
        ]);
        const set = rules.flatMap(({ body }) =>
            body
                .split(';')
                .map((line) => line.trim())
                .filter((line) => line !== '')
        );
        expect(set.filter((line) => !known.has(line.split(':')[0] ?? ''))).toEqual([]);
        // A color by scheme, so neither theme is left with the other's.
        const colored = set.filter((line) => line.includes('#'));
        expect(colored.length).toBeGreaterThan(0);
        expect(colored.filter((line) => !pair(line.replace(/^[^:]+:\s*/, '')))).toEqual([]);
    });

    it('name every type size, weight and line height', () => {
        expect([
            ...loose(
                'font-size',
                /^(var\(--dk-text-[a-z]+\)|max\(var\(--dk-text-body\), 16px\)|inherit)$/,
                /^[\d.]+em$/
            ),
            ...loose('font-weight', /^var\(--(dk-weight-[a-z]+|weight-mark)\)$/),
            ...loose('line-height', /^var\(--dk-(leading-[a-z]+|space-\d)\)$/),
            // The widget's frame sets its text at the reader's own size, which no host's root can scale.
            ...loose(
                'font',
                /^(inherit|medium\/var\(--dk-leading-[a-z]+\) var\(--dk-font-sans\))$/
            ),
        ]).toEqual([]);
    });

    it.each([
        ['.results-heading', ['--dk-text-title']],
        // The second is the phone's.
        ['.product-name', ['--dk-text-display', '--dk-text-heading']],
    ])('let a page set the size, the face and the weight of %s', (selector, sizes) => {
        const body = [...sheet('styles.css').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
            .filter(([, head]) => (head ?? '').trim() === selector)
            .map(([, , declared]) => declared ?? '')
            .join('');
        const set = (property: string) =>
            [...body.matchAll(new RegExp(`${property}:\\s*([^;]+);`, 'g'))].map(
                ([, value]) => value
            );
        expect(set('font-size')).toEqual(
            sizes.map((size) => `var(--dk-page-title-size, var(${size}))`)
        );
        expect(set('font-family')).toEqual(['var(--dk-display-font, inherit)']);
        expect(set('font-weight')).toEqual(['var(--dk-display-weight, var(--dk-weight-strong))']);
    });

    it('name every corner and every shadow', () => {
        expect([
            ...loose('border-radius', /^((var\(--dk-radius(-[a-z]+)?\)|0)( |$))+$/, /^[\d.]+em$/),
            ...loose('box-shadow', /^(var\(--dk-shadow-raised\)|none)$/),
        ]).toEqual([]);
    });
});

/** Every declaration in the sheets, as its property and its value, with where it is. */
const everyDeclaration = () =>
    SHEETS.flatMap((at) =>
        [...sheet(at).matchAll(/(?<![-\w])([a-z-]+):\s*([^;{}]+);/g)].map((match) => ({
            at,
            property: match[1] ?? '',
            value: (match[2] ?? '').trim().replace(/\s+/g, ' '),
        }))
    );

/**
 * Where a pixel belongs, as the tokens say: a border or a ring, which must
 * not scale, and the floor below which a phone zooms a field.
 */
const PIXEL_ALLOWED = [
    ({ property }: { property: string }) => /^(border|outline)(-[a-z]+)*$/.test(property),
    ({ value }: { value: string }) => value === 'max(var(--dk-text-body), 16px)',
];

/** The breakpoints the tokens name, as a media query writes them. */
const BREAKPOINTS = [
    NARROW,
    `${NARROW} and (min-height: 34rem)`,
    TOUR_SHEET,
    '(min-width: 36rem) and (max-height: 34rem)',
    STRIP_NARROW,
    '(max-width: 12rem)',
];

describe('the focus ring', () => {
    it("reads the kit's focus role, falling back to the accent as the kit's own rings do", () => {
        const rings = everyDeclaration().filter(({ property }) => property === 'outline');
        expect(rings.length).toBeGreaterThan(0);
        expect(
            rings
                .filter(({ value }) => value.includes('--dk-accent'))
                .filter(({ value }) => !value.includes('var(--dk-focus, var(--dk-accent))'))
                .map(({ at, value }) => `${at}: outline: ${value}`)
        ).toEqual([]);
    });
});

describe('the units', () => {
    it('keep pixels to what must not scale', () => {
        const stray = everyDeclaration()
            .filter(({ value }) => /\dpx/.test(value))
            .filter((declaration) => !PIXEL_ALLOWED.some((allowed) => allowed(declaration)))
            .map(({ at, property, value }) => `${at}: ${property}: ${value}`);
        expect(stray).toEqual([]);
    });

    it('drop the room of a button in the strip at the width the script moves the button', () => {
        const rules = [
            ...sheet('styles.css').matchAll(
                /@media ([^{]+)\{\s*\.strip-wide \{\s*display: none;\s*\}\s*\}/g
            ),
        ];
        expect(rules.map(([, query = '']) => query.trim())).toEqual([STRIP_NARROW]);
    });

    it('break only where the tokens name a breakpoint', () => {
        const queries = [...SHEETS, 'widget/host.css'].flatMap((at) =>
            [...sheet(at).matchAll(/@media ([^{]+)\{/g)]
                .map((match) => (match[1] ?? '').trim())
                .filter((query) => /width|height/.test(query))
                .map((query) => ({ at, query }))
        );
        expect(queries.length).toBeGreaterThan(0);
        expect(
            queries
                .filter(({ query }) => !BREAKPOINTS.includes(query))
                .map(({ at, query }) => `${at}: ${query}`)
        ).toEqual([]);
        const named = readFileSync(join(__dirname, 'tokens.css'), 'utf8');
        for (const breakpoint of BREAKPOINTS) {
            // Each part of the query, as the list says it: "up to 48rem", "at least 34rem tall", with "or"
            // for a comma.
            const said = breakpoint
                .replace(', ', ' or ')
                .split(/(?<= and | or )/)
                .map((part) =>
                    part
                        .replace(/\(max-width: (.*)\)/, 'up to $1')
                        .replace(/\(min-width: (.*)\)/, 'at least $1')
                        .replace(/\(min-height: (.*)\)/, 'at least $1 tall')
                        .replace(/\(max-height: (.*)\)/, 'up to $1 tall')
                )
                .join('');
            expect(named.replace(/\s+\*\s+/g, ' '), breakpoint).toContain(said);
        }
    });
});

/** The properties that set space around or between things. */
const SPACING =
    /^(gap|row-gap|column-gap|margin(-[a-z]+)*|padding(-[a-z]+)*|inset(-[a-z]+)*|top|bottom|left|right)$/;

describe('the spacing', () => {
    it('takes every gap, margin and padding from the steps', () => {
        const stray = everyDeclaration()
            .filter(({ property }) => SPACING.test(property))
            // The search box's space follows its own text, as its sizes do.
            .filter(({ at }) => at !== RELATIVE)
            .filter(({ value }) =>
                /\d*\.?\d+(rem|em)\b/.test(value.replace(/var\(--[a-z-]+\d?\)/g, ''))
            )
            .map(({ at, property, value }) => `${at}: ${property}: ${value}`);
        expect(stray).toEqual([]);
    });
});
