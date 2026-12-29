import { isList } from './index-builder.js';
import { named } from './named.js';
import { type AttributeValue, type EngineConfig, EngineError, type Filter } from './types.js';

/**
 * Filters narrow the candidate set before anything is scored.
 *
 * Each one is checked against the config first, so a filter on an attribute
 * nobody declared, or one its attribute's kind cannot take, is reported as the
 * caller's mistake rather than quietly matching nothing.
 */

export const checkFilter = (config: EngineConfig, filter: Filter): void => {
    const kind = named(config.attributes, filter.attribute);
    if (!kind) {
        throw new EngineError('unknown_attribute', `no attribute named ${filter.attribute}`);
    }
    if ('range' in filter && kind !== 'number') {
        throw new EngineError(
            'wrong_attribute_kind',
            `attribute ${filter.attribute} is ${kind}, and only a number attribute takes a range`
        );
    }
    if ('eq' in filter && typeof filter.eq === 'boolean' && kind !== 'boolean') {
        throw new EngineError(
            'wrong_attribute_kind',
            `attribute ${filter.attribute} is ${kind}, and only a boolean attribute takes true or false`
        );
    }
    const words = 'in' in filter || ('eq' in filter && typeof filter.eq === 'string');
    if (words && kind !== 'keyword') {
        throw new EngineError(
            'wrong_attribute_kind',
            `attribute ${filter.attribute} is ${kind}, and only a keyword attribute takes a word`
        );
    }
};

/** Whether a value is the one wanted, or a list of values holds it. */
export const holds = (value: AttributeValue | undefined, wanted: string | boolean): boolean =>
    isList(value) ? typeof wanted === 'string' && value.includes(wanted) : value === wanted;

/** Whether a number is in a range, `from` inclusive and `to` exclusive. */
export const inRange = (
    value: number,
    { from, to }: { readonly from?: number; readonly to?: number }
): boolean => (from === undefined || value >= from) && (to === undefined || value < to);

/** A filter ready to be asked about one value after another. */
export interface ReadyFilter {
    readonly attribute: string;
    matches(value: AttributeValue | undefined): boolean;
}

/** Readies a filter for one search, with a list of values as a set. */
export const readyFilter = (filter: Filter): ReadyFilter => {
    const { attribute } = filter;
    if ('range' in filter) {
        const { range } = filter;
        return {
            attribute,
            matches: (value) => typeof value === 'number' && inRange(value, range),
        };
    }
    if ('eq' in filter) {
        const { eq } = filter;
        return { attribute, matches: (value) => holds(value, eq) };
    }
    const wanted = new Set<AttributeValue | undefined>(filter.in);
    return {
        attribute,
        matches: (value) =>
            isList(value) ? value.some((held) => wanted.has(held)) : wanted.has(value),
    };
};
