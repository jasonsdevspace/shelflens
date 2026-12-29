import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { render as draw, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { type ReactNode, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { nth } from '../test/dom.js';
import { heard, toHaveHeardOnly, toHear } from '../test/heard.js';
import { parseCsv, type Table } from './csv.js';
import { guessMapping, type Mapping } from './mapping.js';
import { MappingEditor, Preview, samplesOf, withField, withSearchOnly } from './MappingEditor.jsx';
import { toCatalog } from './to-catalog.js';

const CSV =
    'Product,List price,Sale,Notes,Maker\nTrail Boot,$100.00,$80.00,waterproof,Acme\nWool Hat,$30.00,$24.00,warm,Acme\nCamp Mug,$12.00,$9.00,enamel,Birch\nRain Shell,$150.00,$120.00,packable,Birch\n';
const TABLE = parseCsv(CSV);

/** The editor and the preview together, as the review shows them. */
const Harness = ({ table = TABLE }: { readonly table?: Table }) => {
    const [mapping, setMapping] = useState<Mapping>(() => guessMapping(table));
    const [note, setNote] = useState<string | undefined>(undefined);
    const result = toCatalog(table, mapping, new Date('2026-10-31T00:00:00Z'));
    return (
        <main>
            <MappingEditor
                table={table}
                mapping={mapping}
                onChange={(next, said) => {
                    setMapping(next);
                    setNote(said);
                }}
            />
            {result.ok ? (
                <Preview
                    catalog={result.catalog}
                    stock={mapping.inStock !== undefined}
                    note={note}
                />
            ) : (
                <p role="alert">{result.error}</p>
            )}
        </main>
    );
};

const preview = () => within(screen.getByRole('list', { name: 'Preview' }));

/** A file's catalog, from the guess the page makes of its columns. */
const catalogOf = (csv: string) => {
    const table = parseCsv(csv);
    const result = toCatalog(table, guessMapping(table), new Date('2026-10-31T00:00:00Z'));
    if (!result.ok) throw new Error(result.error);
    return result.catalog;
};

/** Each fact on each card, in the order it is read. */
const factsShown = () =>
    preview()
        .getAllByRole('listitem')
        .map((card) =>
            within(card)
                .queryAllByRole('paragraph')
                .map((fact) => fact.textContent)
        );

/** Drawn under the page's status line, as the page for a visitor's catalog draws the editor. */
const render = (ui: ReactNode) => draw(ui, { wrapper: StatusProvider });

describe('what each choice says', () => {
    it('shows what a column holds beside its name, and the part it feeds now when that is another', () => {
        render(<Harness />);
        const options = within(screen.getByLabelText('Brand'))
            .getAllByRole('option')
            .map((option) => option.textContent);
        expect(options).toContain('Notes, like waterproof and warm');
        expect(options).toContain('Maker, like Acme and Birch');
        // The column the name comes from is offered to the brand as already taken.
        expect(options).toContain('Product, used for Name, like Trail Boot and Wool Hat');
    });

    it('says only that a column is taken when it bears the name of the part it feeds', () => {
        render(<Harness />);
        const options = within(screen.getByLabelText('Name'))
            .getAllByRole('option')
            .map((option) => option.textContent);
        expect(options).toContain('Maker, used for Brand, like Acme and Birch');
        const table = parseCsv('Name,Price,Brand\nBench,120,Oak & Co\n');
        render(
            <MappingEditor table={table} mapping={guessMapping(table)} onChange={() => undefined} />
        );
        const second = nth(screen.getAllByLabelText('Price'), 1, 'a second Price label');
        expect(
            within(second)
                .getAllByRole('option')
                .map((option) => option.textContent)
        ).toContain('Brand, already used, like Oak & Co');
    });

    it('cuts a long value short, and leaves out a column with nothing in it', () => {
        const table = parseCsv('name,price,notes\nA very long product name indeed here,1,\nB,2,\n');
        expect(samplesOf(table, 'name')).toBe('A very long product nam\u2026 and B');
        expect(samplesOf(table, 'notes')).toBe('');
    });

    it('says when choosing a column takes it from another part, under that part and aloud', async () => {
        render(<Harness />);
        await userEvent.selectOptions(screen.getByLabelText('Description'), 'Maker');
        expect(screen.getByLabelText('Brand')).toHaveValue('');
        expect(screen.getByLabelText('Brand')).toHaveAccessibleDescription(
            'Its column, Maker, went to Description.'
        );
        // Said with the preview it changed, as one line, so neither cuts the other off.
        const line =
            'Brand no longer has a column, since Maker went to Description. Preview updated. The first product is Trail Boot, $100.';
        await toHear(line);
        expect(heard()).toEqual([line]);
        // A change the cards do not show is not said as another preview, without the note.
        await userEvent.click(screen.getByRole('checkbox', { name: 'Notes' }));
        await toHaveHeardOnly([line]);
        // The next choice is a new one, so the note goes.
        await userEvent.selectOptions(screen.getByLabelText('Colors'), 'Notes');
        expect(screen.getByLabelText('Brand')).not.toHaveAccessibleDescription();
        await toHear('Preview updated. The first product is Trail Boot, $100.');
    });
});

describe('what the mapping tells the visitor', () => {
    it('says what a part left Not used becomes, and what ticking a column to search does', () => {
        render(<Harness />);
        expect(screen.getByText(/A part left “Not used” gets a default/)).toHaveTextContent(
            'Only “Name” and “Price” need a column. A part left “Not used” gets a default: the brand “Unbranded”, the category “All products”, in stock, and members pay the guest price. Prices show in dollars unless the file marks them as euros or pounds. A rating with no number of reviews counts as 1 rating.'
        );
        expect(
            screen.getByText('Words in a ticked column find a product but are not shown on it.')
        ).toBeInTheDocument();
    });
});

describe('the preview', () => {
    it('shows the parts a guess can get wrong: the description, the rating and the ID', () => {
        render(
            <Preview
                stock
                catalog={catalogOf(
                    'name,price,description,stars,reviews,code\nBench,120,Solid oak with a waxed finish,4.5,12,B-1\n'
                )}
            />
        );
        expect(
            preview().getByText('Description: Solid oak with a waxed finish')
        ).toBeInTheDocument();
        expect(preview().getByText('Rating: 4.5 out of 5, from 12 ratings')).toBeInTheDocument();
        expect(preview().getByText('Product ID: B-1')).toBeInTheDocument();
    });

    it('names each fact by its part, the price first and the description last, and leaves out an empty one', () => {
        render(
            <Preview
                stock
                catalog={catalogOf(
                    'name,price,member price,in stock,brand,category,colors,sizes,material,stars,reviews,id,description\n' +
                        'Trail Boot,140,119,no,Acme,Footwear > Boots,"Navy, Teal",9,Leather,4.5,12,TB-1,Dry feet\n' +
                        'Bench,120,120,yes,,,,,Oak,,,B-1,\n'
                )}
            />
        );
        expect(
            preview()
                .getAllByRole('heading', { level: 3 })
                .map((name) => name.textContent)
        ).toEqual(['Trail Boot', 'Bench']);
        expect(factsShown()).toEqual([
            [
                'Price: $140',
                'Member price: $119',
                'In stock: no',
                'Brand: Acme',
                'Category: Footwear › Boots',
                'Colors: Navy, Teal',
                'Sizes: 9',
                'Material: Leather',
                'Rating: 4.5 out of 5, from 12 ratings',
                'Product ID: TB-1',
                'Description: Dry feet',
            ],
            [
                'Price: $120',
                'In stock: yes',
                'Brand: Unbranded',
                'Category: All products',
                'Material: Oak',
                'Product ID: B-1',
            ],
        ]);
    });

    it('says whether each product is in stock while a column is chosen for it, and names no stock when none is', async () => {
        render(<Harness table={parseCsv('name,price,in stock\nBoot,1,no\nHat,2,yes\nMug,3,\n')} />);
        const stock = () =>
            factsShown().map((facts) => facts.filter((fact) => fact.startsWith('In stock')));
        expect(stock()).toEqual([['In stock: no'], ['In stock: yes'], ['In stock: yes']]);
        await userEvent.selectOptions(screen.getByLabelText('In stock'), 'Not used');
        expect(stock()).toEqual([[], [], []]);
        const line = 'Preview updated. The first product is Boot, $1.';
        await toHear(line);
    });

    it('says a column chosen for stock, though every product stays in stock', async () => {
        render(<Harness table={parseCsv('name,price,left\nBoot,1,4\nHat,2,6\n')} />);
        expect(preview().queryByText(/^In stock/)).not.toBeInTheDocument();
        await userEvent.selectOptions(screen.getByLabelText('In stock'), 'left');
        expect(preview().getAllByText('In stock: yes')).toHaveLength(2);
        await toHear('Preview updated. The first product is Boot, $1.');
    });

    it('ends a list of colors or sizes in an ellipsis only where it is cut at three', () => {
        render(
            <Preview
                stock
                catalog={catalogOf(
                    'name,price,colors,sizes\nBoot,1,"Navy, Teal, Slate, Rust","8, 9, 10"\nHat,2,"Oat, Rust, Navy","S, M, L, XL"\n'
                )}
            />
        );
        expect(preview().getByText('Colors: Navy, Teal, Slate\u2026')).toBeInTheDocument();
        expect(preview().getByText('Sizes: 8, 9, 10')).toBeInTheDocument();
        expect(preview().getByText('Colors: Oat, Rust, Navy')).toBeInTheDocument();
        expect(preview().getByText('Sizes: S, M, L\u2026')).toBeInTheDocument();
    });

    it('sends a visitor who finds a wrong part to the column choices, by their heading', () => {
        render(<Harness />);
        const { textContent: choices } = screen.getByRole('heading', { name: /^Where each part/ });
        expect(
            screen.getByText(`Fix a wrong or missing part under \u201c${choices}\u201d.`)
        ).toBeInTheDocument();
    });

    it('says a change to any part the cards show, though the first product keeps its name and price', async () => {
        render(<Harness />);
        await userEvent.selectOptions(screen.getByLabelText('Brand'), 'Notes');
        const line = 'Preview updated. The first product is Trail Boot, $100.';
        await toHear(line);
        // The same words for another new preview are said again, once, as the changes end up.
        await userEvent.selectOptions(screen.getByLabelText('Brand'), 'Maker');
        await userEvent.selectOptions(screen.getByLabelText('Colors'), 'Notes');
        await toHaveHeardOnly([line, line]);
    });

    it('says a change that only the second product shows', async () => {
        render(<Harness table={parseCsv('name,price,notes\nBoot,1,\nHat,2,Teal\n')} />);
        await userEvent.selectOptions(screen.getByLabelText('Colors'), 'notes');
        const colors = factsShown().map((facts) => facts.filter((fact) => /^Colors/.test(fact)));
        expect(colors).toEqual([[], ['Colors: Teal']]);
        await toHear('Preview updated. The first product is Boot, $1.');
    });

    it('says nothing when a change leaves the cards as they were', async () => {
        render(<Harness />);
        await userEvent.click(screen.getByRole('checkbox', { name: 'Notes' }));
        await toHaveHeardOnly([]);
    });

    it('cuts a long value by character, so an emoji is never split', () => {
        const table = parseCsv('name,price\nUltra comfy trail shoes \u{1F45F} red,1\n');
        expect(samplesOf(table, 'name')).toBe('Ultra comfy trail shoes\u2026');
        // The emoji is the last character kept, where cutting by code unit would split it.
        const emoji = parseCsv('name,price\nUltra comfy trail shoe\u{1F45F}\u{1F45F} red,1\n');
        expect(Array.from(samplesOf(emoji, 'name')).every((char) => char !== '\uFFFD')).toBe(true);
        expect(samplesOf(emoji, 'name')).toBe('Ultra comfy trail shoe\u{1F45F}\u2026');
    });

    it('says nothing of the first guess, and says each preview once the guess is changed', async () => {
        render(<Harness />);
        await toHaveHeardOnly([]);
        await userEvent.selectOptions(screen.getByLabelText('Price'), 'Sale');
        await toHear('Preview updated. The first product is Trail Boot, $80.');
    });
});

describe('changing the mapping', () => {
    it('starts from the guess, with three products to check', async () => {
        render(<Harness />);
        expect(screen.getByLabelText('Name')).toHaveValue('Product');
        expect(screen.getByLabelText('Price')).toHaveValue('List price');
        expect(screen.getByLabelText('Brand')).toHaveValue('Maker');
        expect(preview().getAllByRole('listitem')).toHaveLength(3);
        expect(preview().getByText('Trail Boot')).toBeInTheDocument();
        expect(preview().getByText('Price: $100')).toBeInTheDocument();
        const audit = await axe.run(document.body, {
            rules: { 'color-contrast': { enabled: false } },
        });
        expect(audit.violations).toEqual([]);
    });

    it('shows the price from another column once it is chosen', async () => {
        render(<Harness />);
        await userEvent.selectOptions(screen.getByLabelText('Price'), 'Sale');
        expect(preview().getByText('Price: $80')).toBeInTheDocument();
        expect(preview().queryByText('Price: $100')).not.toBeInTheDocument();
    });

    it('says the name is needed when no column is chosen for it, and recovers when one is', async () => {
        render(<Harness />);
        await userEvent.selectOptions(screen.getByLabelText('Name'), 'Choose a column');
        expect(screen.getByRole('alert')).toHaveTextContent(
            'Choose a column for “Name”. A column headed “name” or “title” is picked for you.'
        );
        await userEvent.selectOptions(screen.getByLabelText('Name'), 'Product');
        expect(preview().getByText('Trail Boot')).toBeInTheDocument();
    });

    it.each([
        ['Check the first product', 'Boot,$1.00\n'],
        ['Check the first two products', 'Boot,$1.00\nHat,$2.00\n'],
        ['Check the first three products', 'Boot,$1.00\nHat,$2.00\nMug,$3.00\nTent,$4.00\n'],
    ])('says to check as many products as it shows: %s', (name, rows) => {
        render(<Preview stock catalog={catalogOf(`name,price\n${rows}`)} />);
        expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument();
    });

    it('offers the columns nothing uses to be searched as words, none of them ticked at first', async () => {
        render(<Harness />);
        const all = within(
            screen.getByRole('group', { name: 'Also search these columns' })
        ).getAllByRole('checkbox');
        for (const box of all) expect(box).not.toBeChecked();
        const words = screen.getByRole('group', { name: 'Also search these columns' });
        expect(within(words).getByLabelText('Notes')).not.toBeChecked();
        expect(within(words).queryByLabelText('Product')).not.toBeInTheDocument();
        await userEvent.click(within(words).getByLabelText('Notes'));
        expect(within(words).getByLabelText('Notes')).toBeChecked();
    });
});

describe('the mapping helpers', () => {
    it('sets a field, and leaves it out when no column is chosen', () => {
        expect(withField({ name: 'a' }, 'price', 'b')).toEqual({ name: 'a', price: 'b' });
        expect(withField({ name: 'a', price: 'b' }, 'price', '')).toEqual({ name: 'a' });
    });

    it('gives a column to one part at most, taking it from the part that had it', () => {
        expect(withField({ name: 'a', brand: 'b' }, 'brand', 'a')).toEqual({ brand: 'a' });
    });

    it('takes a column out of the words when it is given to a field', () => {
        expect(withField({ searchOnly: ['b', 'c'] }, 'brand', 'b')).toEqual({
            brand: 'b',
            searchOnly: ['c'],
        });
        expect(withField({ searchOnly: ['b'] }, 'brand', 'b')).toEqual({ brand: 'b' });
    });

    it('adds and takes away a column searched as words, once each', () => {
        expect(withSearchOnly({}, 'a', true)).toEqual({ searchOnly: ['a'] });
        expect(withSearchOnly({ searchOnly: ['a'] }, 'a', true)).toEqual({ searchOnly: ['a'] });
        expect(withSearchOnly({ searchOnly: ['a'] }, 'a', false)).toEqual({});
    });
});

describe('the preview', () => {
    it('names a member price where members pay less only at the top of a range, as the store does', () => {
        const result = toCatalog(TABLE, guessMapping(TABLE), new Date('2026-10-31T00:00:00Z'));
        if (!result.ok) throw new Error(result.error);
        const [first, ...rest] = result.catalog.products;
        if (!first) throw new Error('expected a product');
        const ranged = {
            ...first,
            price: { guest: { min: 5000, max: 6000 }, member: { min: 5000, max: 5500 } },
        };
        render(<Preview stock catalog={{ ...result.catalog, products: [ranged, ...rest] }} />);
        expect(preview().getAllByRole('listitem')[0]).toHaveTextContent('Member price: $50 to $55');
    });
});
