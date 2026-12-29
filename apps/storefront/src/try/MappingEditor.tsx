import { ChoiceField, SelectField, useStatus } from '@jasonsdevspace/design-kit/react';
import { keysOf, paysLess } from '@shelflens/api';
import { type Catalog, categoryNames, type Product } from '@shelflens/catalog';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { formatPriceRange } from '../format/money.js';
import { ratingText } from '../format/rating.js';
import type { Table } from './csv.js';
import type { MappedField, Mapping } from './mapping.js';
import { DEFAULT_BRAND, DEFAULT_CATEGORY } from './to-catalog.js';

/**
 * The visitor's say over the guess: which column feeds each part of a
 * product, which others are searched as words, and three products to check,
 * so a wrong guess is seen and put right before the store is built.
 */

const FIELD_LABELS: Readonly<Record<MappedField, string>> = {
    name: 'Name',
    price: 'Price',
    description: 'Description',
    brand: 'Brand',
    category: 'Category',
    colors: 'Colors',
    sizes: 'Sizes',
    material: 'Material',
    memberPrice: 'Member price',
    rating: 'Rating',
    ratingCount: 'Number of reviews',
    inStock: 'In stock',
    id: 'Product ID',
};

/** The heading over the column choices, which the line over the preview names. */
const CHOICES_HEADING = 'Where each part of a product comes from';

/** The two parts a store cannot do without. Every other part has a default. */
const REQUIRED = new Set<MappedField>(['name', 'price']);

const FIELDS = keysOf(FIELD_LABELS);

/**
 * The mapping with one field changed, or left out when no column is chosen.
 * A column feeds one part at most, as the guess keeps it, so giving it to this
 * part takes it from any other, whose choice then shows Not used.
 */
export const withField = (mapping: Mapping, field: MappedField, header: string): Mapping => {
    const rest: { -readonly [Field in MappedField]?: string } = {};
    for (const other of FIELDS) {
        const column = mapping[other];
        if (other !== field && column !== undefined && column !== header) rest[other] = column;
    }
    const searchOnly = (mapping.searchOnly ?? []).filter((column) => column !== header);
    const next: Mapping = header === '' ? rest : { ...rest, [field]: header };
    return searching(next, searchOnly);
};

/** The mapping with these columns searched as words, or with none named when there are none. */
const searching = (
    { searchOnly: _none, ...rest }: Mapping,
    searchOnly: readonly string[]
): Mapping => (searchOnly.length > 0 ? { ...rest, searchOnly } : rest);

/** The mapping with a column added to, or taken from, the ones searched as words. */
export const withSearchOnly = (mapping: Mapping, header: string, on: boolean): Mapping => {
    const others = (mapping.searchOnly ?? []).filter((column) => column !== header);
    return searching(mapping, on ? [...others, header] : others);
};

/** Text cut to so many characters, by character rather than by code unit, so no emoji is split. */
const cut = (text: string, characters: number): string => {
    const all = Array.from(text);
    return all.length > characters
        ? `${all
              .slice(0, characters - 1)
              .join('')
              .trimEnd()}\u2026`
        : text;
};

/** The longest a sample value runs in an option before it is cut. */
const SAMPLE_CHARACTERS = 24;

/** The first two different values a column holds, cut short, so an option says what it is. */
export const samplesOf = (table: Table, header: string): string => {
    const index = table.headers.indexOf(header);
    const seen = new Set<string>();
    for (const row of table.rows) {
        const value = (row[index] ?? '').trim();
        if (value === '' || seen.has(value)) continue;
        seen.add(value);
        if (seen.size === 2) break;
    }
    return [...seen].map((value) => cut(value, SAMPLE_CHARACTERS)).join(' and ');
};

/** What an option says: the column, the part it feeds now when that is another, and what it holds. */
const optionText = (header: string, usedFor: MappedField | undefined, samples: string): string =>
    [header, usedFor && usedText(header, usedFor), samples && `like ${samples}`]
        .filter(Boolean)
        .join(', ');

/** The part a column feeds, or only that it is taken when the column bears the part's own name. */
const usedText = (header: string, usedFor: MappedField): string =>
    header.trim().toLowerCase() === FIELD_LABELS[usedFor].toLowerCase()
        ? 'already used'
        : `used for ${FIELD_LABELS[usedFor]}`;

/** A column that went from one part to another, so the part it left can say where it went. */
interface Moved {
    readonly from: MappedField;
    readonly to: MappedField;
    readonly header: string;
}

export const MappingEditor = ({
    table,
    mapping,
    onChange,
}: {
    readonly table: Table;
    readonly mapping: Mapping;
    /** The new mapping, with what to say of a column it moved from one part to another. */
    readonly onChange: (mapping: Mapping, note?: string) => void;
}) => {
    const id = useId();
    const [moved, setMoved] = useState<Moved | undefined>(undefined);
    // What each column holds depends on the file alone, so it is found once for it.
    const samples = useMemo(
        () => new Map(table.headers.map((header) => [header, samplesOf(table, header)])),
        [table]
    );
    const usedFor = (header: string, field: MappedField): MappedField | undefined =>
        FIELDS.find((other) => other !== field && mapping[other] === header);
    const choose = (field: MappedField, header: string) => {
        const from = header === '' ? undefined : usedFor(header, field);
        setMoved(from ? { from, to: field, header } : undefined);
        // Said with the preview that follows, as one line, so neither cuts the other off.
        onChange(
            withField(mapping, field, header),
            from
                ? `${FIELD_LABELS[from]} no longer has a column, since ${header} went to ${FIELD_LABELS[field]}.`
                : undefined
        );
    };
    // What the field says under its label: that the store needs it, and where its column went.
    const hintOf = (field: MappedField) =>
        [
            REQUIRED.has(field) ? 'Needed' : '',
            moved?.from === field
                ? `Its column, ${moved.header}, went to ${FIELD_LABELS[moved.to]}.`
                : '',
        ]
            .filter(Boolean)
            .join('. ') || undefined;
    const fed = new Set(FIELDS.map((field) => mapping[field]));
    const others = table.headers.filter((header) => !fed.has(header));
    return (
        <>
            <h2>{CHOICES_HEADING}</h2>
            <p className="dk-muted">
                These are guesses from your column names and what is in them. Change any that are
                wrong. Only &ldquo;Name&rdquo; and &ldquo;Price&rdquo; need a column. A part left
                &ldquo;Not used&rdquo; gets a default: the brand &ldquo;{DEFAULT_BRAND}&rdquo;, the
                category &ldquo;{DEFAULT_CATEGORY}&rdquo;, in stock, and members pay the guest
                price. Prices show in dollars unless the file marks them as euros or pounds. A
                rating with no number of reviews counts as 1 rating.
            </p>
            {/* A plain form, so the kit sets the step between the row of fields and the columns to search. */}
            <form>
                <div className="dk-fields try-mapping">
                    {FIELDS.map((field) => (
                        <SelectField
                            key={field}
                            id={`${id}-${field}`}
                            label={FIELD_LABELS[field]}
                            hint={hintOf(field)}
                            aria-required={REQUIRED.has(field) ? true : undefined}
                            value={mapping[field] ?? ''}
                            onChange={(event) => choose(field, event.target.value)}
                        >
                            <option value="">
                                {REQUIRED.has(field) ? 'Choose a column' : 'Not used'}
                            </option>
                            {table.headers.map((header) => (
                                <option key={header} value={header}>
                                    {optionText(
                                        header,
                                        usedFor(header, field),
                                        samples.get(header) ?? ''
                                    )}
                                </option>
                            ))}
                        </SelectField>
                    ))}
                </div>
                {others.length > 0 && (
                    <ChoiceField
                        className="try-search-only"
                        label="Also search these columns"
                        hint="Words in a ticked column find a product but are not shown on it."
                        name={`${id}-search-only`}
                        type="checkbox"
                        row
                        choices={others.map((header) => ({
                            value: header,
                            label: header,
                            checked: (mapping.searchOnly ?? []).includes(header),
                            onChange: (event) =>
                                onChange(withSearchOnly(mapping, header, event.target.checked)),
                        }))}
                    />
                )}
            </form>
        </>
    );
};

/** The longest a description runs in the preview before it is cut. */
const EXCERPT_CHARACTERS = 90;

/** The most colors or sizes a card names. */
const LISTED = 3;

/** The first few values of a list, with an ellipsis where there are more. */
const listed = (values: readonly string[]): string =>
    values.slice(0, LISTED).join(', ') + (values.length > LISTED ? '\u2026' : '');

/** A guest's or a member's price, as the cards and the message for a new preview both say it. */
const priceOf = ({ min, max }: Product['price']['guest'], { currency, locale }: Catalog): string =>
    formatPriceRange({ amount: min, currency }, { amount: max, currency }, locale);

/** What a card says of a product: its name, then each fact under the name its column choice has. */
const factsOf = (
    product: Product,
    catalog: Catalog,
    categories: ReadonlyMap<string, string>,
    stock: boolean
): readonly string[] => {
    // In the order they are read, with the description last, since it is the longest.
    const facts: Readonly<Record<Exclude<MappedField, 'name' | 'ratingCount'>, string | false>> = {
        price: priceOf(product.price.guest, catalog),
        // By the store's own rule, so the preview and the store name a member price alike.
        memberPrice: paysLess(product, 'member') && priceOf(product.price.member, catalog),
        inStock: stock && (product.variants[0]?.inStock ? 'yes' : 'no'),
        brand: product.brand,
        category: product.categoryPath.map((id) => categories.get(id) ?? id).join(' › '),
        colors: listed(product.colors),
        sizes: listed(product.sizes),
        material: product.material,
        rating:
            product.rating.count > 0 &&
            ratingText(product.rating.average, product.rating.count, catalog.locale),
        id: product.sku,
        description: cut(product.description, EXCERPT_CHARACTERS),
    };
    return [
        product.name,
        ...keysOf(facts).flatMap((field) =>
            facts[field] ? `${FIELD_LABELS[field]}: ${facts[field]}` : []
        ),
    ];
};

/** What the heading asks to check, by how many products there are. */
const COUNTED = ['', 'product', 'two products', 'three products'];

/**
 * The first three products, for the visitor to check. Each time what
 * they show changes from the first guess, it is said, with any note about
 * a column that moved, as one line. A change that leaves them as they were,
 * such as another column searched as words, says nothing. The first products
 * after a file was refused are news too, so they are said.
 */
export const Preview = ({
    catalog,
    stock,
    note,
    afterRefusal = false,
    hold = false,
}: {
    readonly catalog: Catalog;
    /** Whether a column feeds the stock, since the cards name it only then. */
    readonly stock: boolean;
    /** What to say first, of a column the last change moved from one part to another. */
    readonly note?: string | undefined;
    /** Whether the file was refused before this, so the first products shown put it right. */
    readonly afterRefusal?: boolean;
    /** Whether to say nothing yet, while the rest of a refused file is checked. */
    readonly hold?: boolean;
}) => {
    const categories = categoryNames(catalog);
    const products = catalog.products.slice(0, 3);
    const [first] = products;
    const cards = products.map((product) => factsOf(product, catalog, categories, stock));
    // The cards are drawn from the same facts, so a change to any part of them is a change to
    // say, and a change they do not show, such as a column searched as words, is not.
    const shows = JSON.stringify(cards);
    const [firstShown] = useState(afterRefusal ? undefined : shows);
    const said =
        hold || shows === firstShown || !first
            ? ''
            : `${note ? `${note} ` : ''}Preview updated. The first product is ${first.name}, ${priceOf(first.price.guest, catalog)}.`;
    const say = useStatus();
    // Said for each new preview, so the same words for a new preview are said again, and for a note.
    // A note let go by the next change is not one, though it leaves the words different.
    const last = useRef<{ readonly shows: string; readonly note: string | undefined }>(undefined);
    useEffect(() => {
        if (hold) return;
        const before = last.current;
        last.current = { shows, note };
        const isNews = before?.shows !== shows || (note !== undefined && before.note !== note);
        if (isNews && said !== '') say(said);
    }, [say, shows, said, note, hold]);
    return (
        <>
            <h2>{`Check the first ${COUNTED[cards.length]}`}</h2>
            <p className="dk-muted">
                Fix a wrong or missing part under &ldquo;{CHOICES_HEADING}
                &rdquo;.
            </p>
            {/* Written out, since Safari drops a list's role where its markers are taken off. */}
            <ul
                className="dk-rows dk-rows-tiles dk-rows-columns try-preview"
                aria-label="Preview"
                role="list"
            >
                {cards.map(([name, ...facts], place) => (
                    <li key={place}>
                        <div className="dk-row">
                            <div className="dk-row-text">
                                <h3 className="dk-row-title">{name}</h3>
                                {facts.map((fact) => (
                                    <p key={fact} className="dk-row-detail">
                                        {fact}
                                    </p>
                                ))}
                            </div>
                        </div>
                    </li>
                ))}
            </ul>
        </>
    );
};
