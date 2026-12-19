// @vitest-environment node
import { transform } from 'lightningcss';
import { describe, expect, it, vi } from 'vitest';

import { cutSheet, DESIGN_KIT_SHEET, sheetCutter, writtenIn } from './widget-sheets.js';

/**
 * The sheet left for a script that writes `dk-used` alone of design-kit's classes, minified as Vite
 * does.
 */
const left = (css: string) =>
    transform({
        filename: 'sheet.css',
        code: Buffer.from(cutSheet(css, writtenIn('a({className:"dk-used"})')).css),
        minify: true,
    }).code.toString();

describe('the classes a script may write', () => {
    it.each([
        [
            'a whole name',
            'a({className:"dk-button dk-small"})',
            ['dk-button', 'dk-small'],
            'dk-but',
        ],
        ['a template', 'a(`dk-button-${size}`)', ['dk-button-large'], 'dk-button'],
        ['a template past a whole name', 'a(`dk-button${end}`)', ['dk-button-large'], 'dk-tile'],
        ['a name joined with +', 'a("dk-tile"+end)', ['dk-tile', 'dk-tile-grid'], 'dk-button'],
        ['a name joined with + and a space', "a('dk-tile-' + end)", ['dk-tile-grid'], 'dk-button'],
    ])('reads %s', (_, script, may, never) => {
        const written = writtenIn(script);
        expect(may.filter((name) => !written(name))).toEqual([]);
        expect(written(never)).toBe(false);
    });

    it('keeps every class for a name built on dk- alone', () => {
        for (const script of ['a(`dk-${kind}`)', 'a("dk-"+kind)']) {
            expect(writtenIn(script)('dk-anything')).toBe(true);
        }
    });

    it('reads no class from a custom property, and leaves every other class alone', () => {
        const written = writtenIn('a("var(--dk-space-4)")');
        expect(written('dk-space-4')).toBe(false);
        expect(written('shelflens')).toBe(true);
    });
});

describe('the sheet cut to those classes', () => {
    it.each([
        ['a rule for a class', '.dk-used', '.dk-gone'],
        ['a list of selectors', '.dk-gone, .dk-used', '.dk-gone, .dk-gone-too'],
        ['a class beside another', '.dk-used:hover > p', '.dk-used.dk-gone'],
        [':is()', ':is(.dk-gone, .dk-used) p', ':is(.dk-gone, .dk-gone-too) p'],
        [':where()', ':where(.dk-gone, .dk-used)', ':where(.dk-gone)'],
        [':has()', '.dk-used:has(.dk-used)', '.dk-used:has(> .dk-gone)'],
        [':not()', '.dk-used:not(.dk-gone)', '.dk-gone:not(.dk-used)'],
        ['one inside another', ':where(:is(.dk-used) p)', ':where(:is(.dk-gone) p)'],
        ['no class of design-kit’s', ':host, p, .other', '.other .dk-gone'],
    ])('reads %s', (_, kept, gone) => {
        expect(left(`${kept} { color: red }`)).toContain('color:red');
        expect(left(`${gone} { color: red }`)).toBe('');
    });

    it('cuts a nested rule and keeps the rule around it', () => {
        const css = left('.dk-used { color: red; & .dk-gone { top: 0 } &:hover { top: 1px } }');
        expect(css).toContain('color:red');
        expect(css).toContain('top:1px');
        expect(css).not.toContain('dk-gone');
    });

    it.each(['@media print', '@supports (display: grid)', '@container (width > 1px)'])(
        'cuts inside %s, and the block too once it is empty',
        (condition) => {
            const css = left(`${condition} { .dk-used { top: 0 } .dk-gone { left: 0 } }`);
            expect(css).toContain('top:0');
            expect(css).not.toContain('dk-gone');
            expect(left(`${condition} { @media screen { .dk-gone { left: 0 } } }`)).toBe('');
        }
    );

    it('keeps an emptied layer, whose first mention sets its place among the others', () => {
        expect(left('@layer first { .dk-gone { top: 0 } } @layer second { p { top: 0 } }')).toMatch(
            /^@layer first;.*@layer second/
        );
    });
});

describe('the sheets of one build', () => {
    it('are cut over one bundle of the script', async () => {
        const script = vi.fn(() => Promise.resolve('a("dk-used")'));
        const cutter = sheetCutter(script);
        await Promise.all([cutter.cut('.dk-gone { top: 0 }'), cutter.cut('.dk-used { top: 0 }')]);
        expect(script).toHaveBeenCalledTimes(1);
        expect(cutter.finish).not.toThrow();
    });

    it('fail the build when no rule was cut, whether no sheet was found or none could be', async () => {
        expect(sheetCutter().finish).toThrow('No design-kit rule was left out');
        const cutter = sheetCutter(() => Promise.resolve('a("dk-"+kind)'));
        await cutter.cut('.dk-gone { top: 0 }');
        expect(cutter.finish).toThrow('No design-kit rule was left out');
    });

    it('are known by the name they are imported under, and no path is read', () => {
        expect('@jasonsdevspace/design-kit/base.css?inline').toMatch(DESIGN_KIT_SHEET);
        for (const other of [
            '../tokens.css?inline',
            '/work/design-kit/src/tokens.css?inline',
            '@jasonsdevspace/design-kit/base.css',
        ]) {
            expect(other).not.toMatch(DESIGN_KIT_SHEET);
        }
    });
});
