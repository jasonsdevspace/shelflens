import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/*
 * The search box keeps its own copy of the rule that hides text from the eye
 * and leaves it to a screen reader, since the widget cannot load the design
 * kit's sheets into a host's page. The copy is held to the kit's rule as the
 * installed package ships it, so a kit release that changes the rule fails
 * here until the copy follows.
 */

const require = createRequire(import.meta.url);

/** Each rule in a sheet, as its selectors and its declarations, at whatever depth it is nested. */
const rulesOf = (css: string) =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)].map((match) => ({
        selectors: (match[1] ?? '').split(',').map((selector) => selector.trim()),
        declarations: (match[2] ?? '')
            .split(';')
            .map((declaration) => declaration.trim().replace(/\s+/g, ' '))
            .filter(Boolean)
            .sort(),
    }));

/** The declarations of the one rule a selector names in a sheet. */
const declarationsFor = (path: string, selector: string) => {
    const rules = rulesOf(readFileSync(path, 'utf8')).filter((rule) =>
        rule.selectors.includes(selector)
    );
    expect(rules, `${selector} in ${path}`).toHaveLength(1);
    return rules[0]?.declarations;
};

describe('the hidden text', () => {
    it("is hidden by the design kit's own declarations", () => {
        const kit = declarationsFor(
            require.resolve('@jasonsdevspace/design-kit/base.css'),
            '.dk-visually-hidden'
        );
        expect(kit?.length).toBeGreaterThan(0);
        expect(declarationsFor(join(__dirname, 'searchbox.css'), '.visually-hidden')).toEqual(kit);
    });
});
