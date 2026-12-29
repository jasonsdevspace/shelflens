import type { Rule, RuleAdjustment, RuleTrigger } from '@jasonsdevspace/shelflens';
import { slugify } from '@shelflens/catalog';

import { count } from '../format/count.js';

/**
 * What the rules form holds, and how it becomes a rule.
 *
 * The form is a merchandiser's view of one rule: a name, the searches it
 * applies to, what it does, and to what. A rule is the engine's view of the
 * same thing. The two translate both ways here, and the form says in its
 * own words what is wrong with it before a rule is made of it.
 */

export type Action = 'pin' | 'boost' | 'bury' | 'hide';
/** What a boost or a bury applies to, in the order the form offers them. */
export const TARGETS = ['product', 'brand'] as const;
export type Target = (typeof TARGETS)[number];

/** Whether a select's value is one of the targets. */
export const isTarget = (value: string): value is Target =>
    TARGETS.some((target) => target === value);

export interface Form {
    readonly id: string;
    readonly name: string;
    readonly words: string;
    readonly action: Action;
    readonly target: Target;
    readonly skus: readonly string[];
    readonly brand: string;
    /** Which of the steps its action offers, for a boost or a bury. */
    readonly step: number;
    /** The strength the rule was opened with, where it is none of the named steps. */
    readonly own?: OwnStep | undefined;
    /** What the rule was opened doing and how strongly, for a visitor who tries another and returns. */
    readonly opened?: Pick<Form, 'action' | 'step'> | undefined;
    /** The parts of an existing rule the form does not edit, kept as they are. */
    readonly kept: Kept;
    /** The products the page has shown while this rule was open, which it may still name. */
    readonly seen: readonly Named[];
    /** The products the rule named as it was opened, which it may still name once it is removed. */
    readonly named: readonly string[];
}

export interface Named {
    readonly sku: string;
    readonly name: string;
}

export interface Kept {
    readonly filter?: RuleTrigger['filter'];
    readonly active?: Rule['active'];
}

export type Problems = Partial<Record<'words' | 'skus' | 'brand', string>> & {
    /** The product field the products' problem is about, given with it. */
    readonly skuAt?: number;
};

interface Step {
    readonly label: string;
    readonly weight: number;
}

interface OwnStep {
    readonly action: Action;
    readonly weight: number;
}

/**
 * The weight each named step means, so the label says what the explain line will. The number goes
 * first, since a narrow phone cuts the end of a label off.
 */
const STEPS: Readonly<Record<'boost' | 'bury', readonly Step[]>> = {
    boost: [
        { label: '1.25×, a little', weight: 1.25 },
        { label: '1.5×, more', weight: 1.5 },
        { label: '2×, a lot', weight: 2 },
    ],
    bury: [
        { label: '0.8×, a little', weight: 0.8 },
        { label: '0.5×, more', weight: 0.5 },
        { label: '0.25×, a lot', weight: 0.25 },
    ],
};

/** The steps a form offers: the named ones, then the rule's own strength where it is none of them. */
export const stepsOf = (action: 'boost' | 'bury', own: Form['own']): readonly Step[] =>
    own?.action === action
        ? [...STEPS[action], { label: `${own.weight}×, as it is`, weight: own.weight }]
        : STEPS[action];

/** The step a form starts an action on: the one the rule was opened with, or the middle one. */
export const startStep = (action: Action, opened: Form['opened']): number =>
    opened?.action === action ? opened.step : 1;

export const ACTIONS: readonly {
    readonly value: Action;
    readonly label: string;
    readonly gloss: string;
}[] = [
    { value: 'pin', label: 'Pin', gloss: 'Put it first, ahead of everything else.' },
    { value: 'boost', label: 'Boost', gloss: 'Move it up.' },
    { value: 'bury', label: 'Bury', gloss: 'Move it down.' },
    { value: 'hide', label: 'Hide', gloss: 'Leave it out.' },
];

/**
 * An id made once from the name, as the catalog makes its ids, with its
 * accents folded, and a short tail so two rules with one name stay apart.
 */
const newId = (name: string): string =>
    `${slugify(name) || 'rule'}-${Math.random().toString(36).slice(2, 6)}`;

export const fresh = (phrase: string | undefined): Form => ({
    id: newId(phrase ?? 'rule'),
    name: '',
    words: phrase ?? '',
    action: 'pin',
    target: 'product',
    skus: [''],
    brand: '',
    step: 1,
    kept: {},
    seen: [],
    named: [],
});

/** Whether a rule names products or a brand, for the two kinds of adjustment. */
const targetOf = (adjustment: RuleAdjustment | undefined): Target =>
    adjustment?.attribute ? 'brand' : 'product';

const actionOf = (rule: Rule): Action => {
    if (rule.pin) return 'pin';
    if (rule.hide) return 'hide';
    if (rule.boost) return 'boost';
    return 'bury';
};

/** Which step an adjustment's weight is, its own where it is none named, or the middle one. */
const stepOf = (
    action: Action,
    adjustment: RuleAdjustment | undefined
): Pick<Form, 'step' | 'own'> => {
    if (!adjustment || (action !== 'boost' && action !== 'bury')) return { step: 1 };
    const { weight } = adjustment;
    const found = STEPS[action].findIndex((step) => step.weight === weight);
    return found === -1 ? { step: STEPS[action].length, own: { action, weight } } : { step: found };
};

/** The products a rule names, or one empty field where it names none, so a problem has a place. */
const productsOf = (rule: Rule, adjustment: RuleAdjustment | undefined): readonly string[] => {
    const named = rule.pin ?? rule.hide ?? adjustment?.ids ?? [];
    return named.length > 0 ? named : [''];
};

/** The form for an existing rule, as far as the form can say it. */
export const formOf = (rule: Rule): Form => {
    const action = actionOf(rule);
    const adjustment = rule.boost?.[0] ?? rule.bury?.[0];
    const skus = productsOf(rule, adjustment);
    const strength = stepOf(action, adjustment);
    return {
        id: rule.id,
        name: rule.name ?? '',
        words: (rule.when?.queries ?? []).join(', '),
        action,
        target: targetOf(adjustment),
        skus,
        brand: adjustment?.attribute?.value ?? '',
        ...strength,
        opened: { action, step: strength.step },
        kept: {
            ...(rule.when?.filter && { filter: rule.when.filter }),
            ...(rule.active && { active: rule.active }),
        },
        seen: [],
        named: skus,
    };
};

/** What the form keeps as it is, said in a line, or nothing when there is nothing. */
export const keptLine = ({ filter, active }: Kept): string | undefined => {
    const lines: string[] = [];
    // Beside its searches and not instead of them, since the engine takes either as enough.
    if (filter) {
        lines.push(
            `This rule also applies whenever the ${filter.attribute} "${filter.value}" is chosen, whatever the search.`
        );
    }
    const dates = [
        active?.from && `from ${active.from.slice(0, 10)}`,
        active?.to && `until ${active.to.slice(0, 10)}`,
    ].filter(Boolean);
    if (dates.length > 0)
        lines.push(`${filter ? 'Either way, it' : 'This rule'} applies ${dates.join(' ')}.`);
    return lines.length > 0 ? `${lines.join(' ')} This form does not change that.` : undefined;
};

const wordsOf = (form: Form): string[] =>
    form.words
        .split(',')
        .map((word) => word.trim())
        .filter((word) => word.length > 0);

const skusOf = (form: Form): string[] => form.skus.map((sku) => sku.trim()).filter(Boolean);

/** Whether the form names products, as a pin and a hide always do. */
export const namesProducts = (form: Form): boolean =>
    form.action === 'pin' || form.action === 'hide' || form.target === 'product';

/** The rule the form describes, once it describes one. */
export const ruleOf = (form: Form): Rule => {
    const name = form.name.trim() || wordsOf(form).join(', ');
    const base: Rule = {
        id: form.id,
        name,
        when: { queries: wordsOf(form), ...(form.kept.filter && { filter: form.kept.filter }) },
        ...(form.kept.active && { active: form.kept.active }),
    };
    if (form.action === 'pin') return { ...base, pin: skusOf(form) };
    if (form.action === 'hide') return { ...base, hide: skusOf(form) };
    const weight = stepsOf(form.action, form.own)[form.step]?.weight ?? 1;
    const adjustment: RuleAdjustment =
        form.target === 'brand'
            ? { attribute: { name: 'brand', value: form.brand }, weight }
            : { ids: skusOf(form), weight };
    return form.action === 'boost'
        ? { ...base, boost: [adjustment] }
        : { ...base, bury: [adjustment] };
};

/** What is wrong with the form, by field, in the merchandiser's words. */
export const problemsOf = (form: Form, known: ReadonlySet<string>): Problems => {
    const problems: { -readonly [Key in keyof Problems]: Problems[Key] } = {};
    if (wordsOf(form).length === 0) {
        problems.words = 'Say which searches this rule applies to, like jacket, jackets.';
    }
    if (namesProducts(form)) {
        const skus = skusOf(form);
        const unknown = skus.find((sku) => !known.has(sku));
        if (skus.length === 0) {
            problems.skus = 'Name at least one product.';
            problems.skuAt = 0;
        } else if (unknown) {
            problems.skus = `\u201c${unknown}\u201d is not the code of a product the results have shown. Choose a product from the list.`;
            problems.skuAt = form.skus.findIndex((sku) => sku.trim() === unknown);
        }
    } else if (!form.brand) {
        problems.brand = 'Choose a brand.';
    }
    return problems;
};

const products = (n: number, locale: string) => count(n, 'product', 'products', locale);
const named = (adjustment: RuleAdjustment, locale: string) =>
    adjustment.attribute
        ? adjustment.attribute.value
        : products(adjustment.ids?.length ?? 0, locale);

/** What a rule does, in a few words, for the list. */
export const summary = (rule: Rule, locale: string): string => {
    const parts: string[] = [];
    if (rule.pin) parts.push(`Pins ${products(rule.pin.length, locale)}`);
    if (rule.hide) parts.push(`Hides ${products(rule.hide.length, locale)}`);
    for (const boost of rule.boost ?? [])
        parts.push(`Boosts ${named(boost, locale)} ${boost.weight}×`);
    for (const bury of rule.bury ?? []) parts.push(`Buries ${named(bury, locale)} ${bury.weight}×`);
    if (rule.active?.from) parts.push(`Active from ${rule.active.from.slice(0, 10)}`);
    return parts.join('. ');
};
