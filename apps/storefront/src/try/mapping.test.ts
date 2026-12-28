// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { parseCsv } from './csv.js';
import { guessMapping } from './mapping.js';
import { sampleCsv } from './sample.js';

describe('guessing the mapping', () => {
    it('maps the sample file from its headers alone', () => {
        expect(guessMapping(parseCsv(sampleCsv()))).toEqual({
            id: 'SKU',
            name: 'Product name',
            description: 'Description',
            brand: 'Brand',
            category: 'Category',
            colors: 'Colors',
            sizes: 'Sizes',
            material: 'Material',
            price: 'Price',
            memberPrice: 'Member price',
            rating: 'Rating',
            ratingCount: 'Reviews',
            inStock: 'In stock',
        });
    });

    it.each([
        ['product_title', 'name'],
        ['Item-Name', 'name'],
        ['Manufacturer', 'brand'],
        ['Colour', 'colors'],
        ['Product Type', 'category'],
        ['Member Price', 'memberPrice'],
        ['qty', 'inStock'],
    ])('reads the header %s as %s', (header, field) => {
        const table = parseCsv(`${header},Price\n3,1.00\n`);
        expect(guessMapping(table)).toMatchObject({ [field]: header });
    });

    it('finds the name, the price and the description from the values when no header says', () => {
        const table = parseCsv(
            'col1,col2,col3\n' +
                'Trail Boot,"A waterproof boot with a grippy sole for long muddy walks in the hills",$120.00\n' +
                'Wool Hat,"A warm knitted hat in soft merino that keeps its shape through a whole winter",$25.00\n'
        );
        expect(guessMapping(table)).toEqual({ name: 'col1', description: 'col2', price: 'col3' });
    });

    it('finds the name and the description from the values in any column order', () => {
        const table = parseCsv(
            'col1,col2,col3\n' +
                '"A waterproof boot with a grippy sole for long muddy walks in the hills",' +
                '$120.00,Trail Boot\n' +
                '"A warm knitted hat in soft merino that keeps its shape through a whole winter",' +
                '$25.00,Wool Hat\n'
        );
        expect(guessMapping(table)).toEqual({ name: 'col3', description: 'col1', price: 'col2' });
    });

    it('does not take a column of plain whole numbers for the price', () => {
        const table = parseCsv('col1,col2\nTrail Boot,12\nWool Hat,40\n');
        expect(guessMapping(table)).toEqual({ name: 'col1' });
    });

    it('leaves a sale price for everyone out of the member price', () => {
        expect(
            guessMapping(parseCsv('name,Price,Sale Price\nBoot,$10.00,$8.00\n')).memberPrice
        ).toBeUndefined();
    });

    it('does not take a text column for the price, or refuse names with numbers in them', () => {
        const table = parseCsv(
            'col1,col2,col3\n' +
                'iPhone 15,"Soft case, 100% recycled, fits the 15 and 15 Pro",$29.00\n' +
                'Boot size 10,"Waxed leather, 2 colors, resoled up to 3 times",$120.00\n'
        );
        expect(guessMapping(table)).toEqual({ name: 'col1', description: 'col2', price: 'col3' });
    });

    it('drops a rating or stock guess whose values do not read', () => {
        const table = parseCsv('name,price,rating,stock\nBoot,1.00,great,lots\n');
        const mapping = guessMapping(table);
        expect(mapping.rating).toBeUndefined();
        expect(mapping.inStock).toBeUndefined();
    });

    it('gives each column to one field at most', () => {
        const table = parseCsv('name,title,price\nBoot,Boot,1.00\n');
        expect(guessMapping(table)).toMatchObject({ name: 'name' });
        expect(
            Object.values(guessMapping(table)).filter((header) => header === 'name')
        ).toHaveLength(1);
    });
});
