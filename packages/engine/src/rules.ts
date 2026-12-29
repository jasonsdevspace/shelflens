import { holds, type ReadyFilter } from './filters.js';
import { readPhrase } from './phrase.js';
import {
    type AttributeKind,
    type AttributeValue,
    EngineError,
    type Rule,
    type RuleAdjustment,
    type RuleEffect,
    type SetAside,
    type SortClause,
} from './types.js';

/**
 * Merchandising rules: a merchandiser's hand on the results.
 *
 * A rule names when it applies, a query or a filter and optionally a date
 * window, and what it does: pin products to the top, boost or bury them,
 * or hide them. Rules read the request and the config only, so they can be
 * changed without touching the index, and every effect a rule has on a
 * result is recorded on that result for explain mode.
 *
 * Boosts and buries move products by changing their relevance score, so they
 * mean nothing under any other sort. Hides apply under every sort, and pins
 * under a sort scoped to the rule's own filter, which is how a category's
 * merchandising survives its position sort, though the rule's boosts and
 * buries are set aside there. A rule whose pins, boosts or buries the sort
 * sets aside is reported, so a page can say that sorting by price switched
 * the merchandising off rather than looking broken.
 */

export interface RulePlan {
    /** Document ids to place first, in this order. */
    readonly pins: readonly string[];
    readonly pinnedBy: ReadonlyMap<string, string>;
    readonly hidden: ReadonlySet<string>;
    /** Score multipliers by document id, with the rules behind them. */
    readonly adjustments: readonly PlannedAdjustment[];
    readonly applied: readonly string[];
    readonly setAside: readonly SetAside[];
}

interface PlannedAdjustment {
    readonly ruleId: string;
    readonly action: 'boost' | 'bury';
    readonly adjustment: RuleAdjustment;
}

const EMPTY_PLAN: RulePlan = {
    pins: [],
    pinnedBy: new Map(),
    hidden: new Set(),
    adjustments: [],
    applied: [],
    setAside: [],
};

/**
 * Reports a rule that names what the engine does not have, or an attribute
 * it cannot match on.
 */
interface Known {
    id(ruleId: string, id: string): void;
    attribute(ruleId: string, name: string): void;
}

const checkAdjustment = (rule: Rule, adjustment: RuleAdjustment, known: Known): void => {
    if (!(adjustment.weight > 0 && Number.isFinite(adjustment.weight))) {
        throw new EngineError(
            'invalid_rule',
            `rule ${rule.id} has a weight that is not a finite number above zero`
        );
    }
    if (!adjustment.ids && !adjustment.attribute) {
        throw new EngineError('invalid_rule', `rule ${rule.id} adjusts nothing`);
    }
    for (const id of adjustment.ids ?? []) known.id(rule.id, id);
    if (adjustment.attribute) known.attribute(rule.id, adjustment.attribute.name);
};

const checkRule = (rule: Rule, known: Known): void => {
    const actions = [rule.pin, rule.boost, rule.bury, rule.hide].filter((a) => a && a.length > 0);
    if (actions.length === 0) throw new EngineError('invalid_rule', `rule ${rule.id} does nothing`);
    for (const id of [...(rule.pin ?? []), ...(rule.hide ?? [])]) known.id(rule.id, id);
    for (const adjustment of [...(rule.boost ?? []), ...(rule.bury ?? [])]) {
        checkAdjustment(rule, adjustment, known);
    }
    if (rule.when?.filter) known.attribute(rule.id, rule.when.filter.attribute);
    checkWindow(rule);
};

/** An instant from a rule's window, or nothing when the window has no edge there. */
const edge = (rule: Rule, which: 'from' | 'to'): number | undefined => {
    const text = rule.active?.[which];
    if (text === undefined) return undefined;
    const at = Date.parse(text);
    if (Number.isNaN(at)) {
        throw new EngineError(
            'invalid_rule',
            `rule ${rule.id} has a window it cannot read: ${text}`
        );
    }
    return at;
};

const checkWindow = (rule: Rule): void => {
    const from = edge(rule, 'from');
    const to = edge(rule, 'to');
    if (from !== undefined && to !== undefined && from > to) {
        throw new EngineError('invalid_rule', `rule ${rule.id} ends before it starts`);
    }
};

/**
 * Refuses a rule that could never do what it says: one that does nothing,
 * shares another's id, weighs nothing, or has a window it cannot read or
 * that ends before it starts, and one that names a document or an attribute
 * the engine does not have, or an attribute other than a keyword, since a
 * rule names a value as text.
 *
 * Run when the engine is created and on every reconfigure, so a mistake in a
 * rules file is reported before a shopper meets it.
 */
export const checkRules = (
    rules: readonly Rule[],
    /** The ids the documents have, such as the map from each to its number. */
    documentIds: { has(id: string): boolean },
    attributes: Readonly<Record<string, AttributeKind>>
): void => {
    const seen = new Set<string>();
    const known: Known = {
        id: (ruleId, id) => {
            if (!documentIds.has(id)) {
                throw new EngineError(
                    'invalid_rule',
                    `rule ${ruleId} names a document that does not exist: ${id}`
                );
            }
        },
        attribute: (ruleId, name) => {
            if (!Object.hasOwn(attributes, name)) {
                throw new EngineError(
                    'invalid_rule',
                    `rule ${ruleId} names an attribute the engine does not have: ${name}`
                );
            }
            if (attributes[name] !== 'keyword') {
                throw new EngineError(
                    'invalid_rule',
                    `rule ${ruleId} names an attribute a rule cannot match on: ${name}`
                );
            }
        },
    };
    for (const rule of rules) {
        if (seen.has(rule.id)) {
            throw new EngineError('invalid_rule', `two rules share the id ${rule.id}`);
        }
        seen.add(rule.id);
        checkRule(rule, known);
    }
};

const isActive = (rule: Rule, now: Date | undefined): boolean => {
    if (!rule.active) return true;
    // A windowed rule needs to know the time. Without it, the rule waits.
    if (!now) return false;
    const at = now.getTime();
    const from = edge(rule, 'from');
    const to = edge(rule, 'to');
    return (from === undefined || from <= at) && (to === undefined || at < to);
};

const filterHasValue = (
    filters: readonly ReadyFilter[],
    attribute: string,
    value: string
): boolean => filters.some((filter) => filter.attribute === attribute && filter.matches(value));

const isTriggered = (
    rule: Rule,
    terms: readonly string[],
    filters: readonly ReadyFilter[]
): boolean => {
    if (!rule.when) return true;
    const query = terms.join(' ');
    const byQuery =
        rule.when.queries?.some((q) => readPhrase(q).terms.join(' ') === query) ?? false;
    const byFilter = rule.when.filter
        ? filterHasValue(filters, rule.when.filter.attribute, rule.when.filter.value)
        : false;
    return byQuery || byFilter;
};

export interface RuleContext {
    readonly terms: readonly string[];
    readonly filters: readonly ReadyFilter[];
    readonly sort: readonly SortClause[];
    readonly now: Date | undefined;
    /** Which filter attribute a scoped sort belongs to, if the sort is one. */
    readonly sortScope: string | undefined;
    /** Whether the request's fixed filters let a product through. Left out where it has none. */
    readonly letsThrough: ((id: string) => boolean) | undefined;
}

/** A draft of the plan, filled in one rule at a time. */
interface Draft {
    readonly pins: string[];
    readonly pinnedBy: Map<string, string>;
    readonly hidden: Set<string>;
    readonly adjustments: PlannedAdjustment[];
    readonly applied: string[];
    /** The rules the sort set aside, each with the pins it would have placed under relevance. */
    readonly aside: { readonly rule: Rule; readonly pins: readonly string[] }[];
    /**
     * The products a set-aside rule would have pinned, so a later rule's pin of
     * one is not counted.
     */
    readonly claimed: Set<string>;
}

/**
 * The pins a rule would have placed under relevance: each product no rule
 * before it pinned or would have pinned. A pin of a hidden product places
 * nothing either, which is only known once every rule is read.
 */
const wouldPin = (draft: Draft, rule: Rule): string[] => {
    const pins = (rule.pin ?? []).filter((id) => !draft.pinnedBy.has(id) && !draft.claimed.has(id));
    for (const id of pins) draft.claimed.add(id);
    return pins;
};

/**
 * What the sort set aside of each rule, once every rule is read, leaving out a
 * rule that lost nothing.
 */
const setAsideOf = (draft: Draft): SetAside[] =>
    draft.aside
        .map(({ rule, pins }) => ({
            ruleId: rule.id,
            ...(rule.name !== undefined && { name: rule.name }),
            pins: pins.filter((id) => !draft.hidden.has(id)).length,
            boosts: (rule.boost ?? []).length,
            buries: (rule.bury ?? []).length,
        }))
        .filter((rule) => rule.pins + rule.boosts + rule.buries > 0);

/** Whether the rule changes the order of the results, which only relevance can take. */
const ordersResults = (rule: Rule): boolean =>
    (rule.pin ?? []).length + (rule.boost ?? []).length + (rule.bury ?? []).length > 0;

/**
 * What a rule keeps under a sort other than relevance. A hide is about what
 * may be shown, not where, so it holds. The effects on the order are set aside.
 */
const keepUnderSort = (draft: Draft, rule: Rule): void => {
    const hides = rule.hide ?? [];
    for (const id of hides) draft.hidden.add(id);
    if (hides.length > 0) draft.applied.push(rule.id);
    if (ordersResults(rule)) draft.aside.push({ rule, pins: wouldPin(draft, rule) });
};

/** Whether the rule moves products by their score, which only relevance reads. */
const scoresResults = (rule: Rule): boolean =>
    (rule.boost ?? []).length + (rule.bury ?? []).length > 0;

/**
 * What a rule reports under the sort scoped to its own filter, which keeps
 * its pins and hides. Its boosts and buries change a score that sort does
 * not read, so they are set aside, and a rule with nothing else does nothing.
 */
const keepUnderOwnSort = (draft: Draft, rule: Rule): void => {
    if ((rule.pin ?? []).length + (rule.hide ?? []).length > 0) draft.applied.push(rule.id);
    if (scoresResults(rule)) draft.aside.push({ rule, pins: [] });
};

const addEffects = (draft: Draft, rule: Rule, relevance: boolean): void => {
    for (const id of rule.pin ?? []) {
        if (draft.pinnedBy.has(id)) continue;
        draft.pins.push(id);
        draft.pinnedBy.set(id, rule.id);
    }
    for (const id of rule.hide ?? []) draft.hidden.add(id);
    if (!relevance) return;
    for (const adjustment of rule.boost ?? []) {
        draft.adjustments.push({ ruleId: rule.id, action: 'boost', adjustment });
    }
    for (const adjustment of rule.bury ?? []) {
        draft.adjustments.push({ ruleId: rule.id, action: 'bury', adjustment });
    }
};

/**
 * What is left of a rule once the products the fixed filters leave out are
 * taken from it, or nothing when it named only those. An adjustment on an
 * attribute names no product, so it stays.
 */
const within = (letsThrough: (id: string) => boolean, rule: Rule): Rule | undefined => {
    const among = (ids: readonly string[] = []) => ids.filter(letsThrough);
    const reaching = (adjustments: readonly RuleAdjustment[] = []) =>
        adjustments.filter(({ attribute, ids }) => attribute ?? ids?.some(letsThrough));
    const left = {
        pin: among(rule.pin),
        hide: among(rule.hide),
        boost: reaching(rule.boost),
        bury: reaching(rule.bury),
    };
    const effects = Object.values(left).some((each) => each.length > 0);
    return effects ? { ...rule, ...left } : undefined;
};

export const planRules = (rules: readonly Rule[], context: RuleContext): RulePlan => {
    if (rules.length === 0) return EMPTY_PLAN;
    const relevance = context.sort[0]?.by === 'relevance';
    const draft: Draft = {
        pins: [],
        pinnedBy: new Map(),
        hidden: new Set(),
        adjustments: [],
        applied: [],
        aside: [],
        claimed: new Set(),
    };

    const { letsThrough } = context;
    for (const each of rules) {
        if (!isActive(each, context.now)) continue;
        if (!isTriggered(each, context.terms, context.filters)) continue;
        const rule = letsThrough ? within(letsThrough, each) : each;
        if (!rule) continue;
        const ownScope =
            rule.when?.filter !== undefined && context.sortScope === rule.when.filter.attribute;
        if (!relevance && !ownScope) {
            keepUnderSort(draft, rule);
            continue;
        }
        if (relevance) draft.applied.push(rule.id);
        else keepUnderOwnSort(draft, rule);
        addEffects(draft, rule, relevance);
    }
    const { pins, pinnedBy, hidden, adjustments, applied } = draft;
    return { pins, pinnedBy, hidden, adjustments, applied, setAside: setAsideOf(draft) };
};

/**
 * The multiplier a document's score gets from the boosts and buries, and
 * whether a bury reached it. Each effect is added to `effects` when it is
 * given.
 */
export const adjustmentsFor = (
    plan: RulePlan,
    id: string,
    attribute: (name: string) => AttributeValue | undefined,
    effects?: RuleEffect[]
): { readonly weight: number; readonly buried: boolean } => {
    let weight = 1;
    let buried = false;
    for (const { ruleId, action, adjustment } of plan.adjustments) {
        const byId = adjustment.ids?.includes(id) ?? false;
        const value = adjustment.attribute ? attribute(adjustment.attribute.name) : undefined;
        const byAttribute =
            adjustment.attribute !== undefined && holds(value, adjustment.attribute.value);
        if (!byId && !byAttribute) continue;
        weight *= adjustment.weight;
        if (action === 'bury') buried = true;
        effects?.push({ ruleId, action, weight: adjustment.weight });
    }
    return { weight, buried };
};
