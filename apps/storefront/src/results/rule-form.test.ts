// @vitest-environment node
import { readFileSync } from 'node:fs';

import type { Rule } from '@jasonsdevspace/shelflens';
import { parseRulesFile } from '@shelflens/api';
import { describe, expect, it } from 'vitest';

import { formOf, fresh, problemsOf, ruleOf, stepsOf, summary } from './rule-form.js';

describe('a rule in a few words', () => {
    it('says a boost and a bury by their factor, as the cards do', () => {
        expect(
            summary(
                {
                    id: 'summer-promo',
                    boost: [{ attribute: { name: 'brand', value: 'Ridgeback' }, weight: 1.5 }],
                    bury: [{ ids: ['SL-1', 'SL-2'], weight: 0.5 }],
                },
                'en-US'
            )
        ).toBe('Boosts Ridgeback 1.5×. Buries 2 products 0.5×');
    });
});

describe('a rule opened and saved untouched', () => {
    const boost = (weight: number): Rule => ({
        id: 'knits',
        name: 'Knits',
        when: { queries: ['sweater'] },
        boost: [{ attribute: { name: 'brand', value: 'Northwind' }, weight }],
    });

    it('is the rule that was opened, for every rule the store starts with', () => {
        const file = new URL('../../public/rules.json', import.meta.url);
        const rules = parseRulesFile(JSON.parse(readFileSync(file, 'utf8')));
        expect(rules.length).toBeGreaterThan(0);
        expect(rules.map((rule) => ruleOf(formOf(rule)))).toEqual(rules);
    });

    it('offers its own strength as it is, beside the named ones and only for what it does', () => {
        const form = formOf(boost(1.4));
        expect(stepsOf('boost', form.own).map((step) => step.label)).toEqual([
            'A little, 1.25×',
            'More, 1.5×',
            'A lot, 2×',
            'As it is, 1.4×',
        ]);
        expect(stepsOf('bury', form.own).map((step) => step.weight)).toEqual([0.8, 0.5, 0.25]);
        expect(ruleOf({ ...form, step: 0 }).boost?.[0]?.weight).toBe(1.25);
    });

    it('offers only the named strengths for a rule that has one of them', () => {
        expect(stepsOf('boost', formOf(boost(1.5)).own)).toHaveLength(3);
    });
});

describe('what is wrong with a rule', () => {
    const pin = (skus: string[]) => ({ ...fresh('jacket'), action: 'pin' as const, skus });

    it('says which product field a product the results have not shown is in', () => {
        const problems = problemsOf(pin(['SL-2', ' SL-9 ']), new Set(['SL-2']));
        expect(problems.skus).toMatch(/^“SL-9” is not the code/);
        expect(problems.skuAt).toBe(1);
    });

    it('puts a rule that names no product on its first product field', () => {
        const problems = problemsOf(pin(['', '']), new Set(['SL-2']));
        expect(problems.skus).toBe('Name at least one product.');
        expect(problems.skuAt).toBe(0);
    });

    it('gives a saved rule that names no product a field to say so on', () => {
        const form = formOf({ id: 'empty', when: { queries: ['jacket'] }, pin: [] });
        expect(form.skus).toEqual(['']);
        expect(problemsOf(form, new Set()).skuAt).toBe(0);
    });

    it('says nothing of a product field when the products are sound', () => {
        expect(problemsOf(pin(['SL-2']), new Set(['SL-2']))).toEqual({});
    });
});

describe('a new rule’s id', () => {
    it('folds the accents of the phrase it starts from, as the catalog’s ids do', () => {
        expect(fresh('café crème').id).toMatch(/^cafe-creme-[a-z0-9]{1,4}$/);
        expect(fresh('').id).toMatch(/^rule-/);
    });
});
