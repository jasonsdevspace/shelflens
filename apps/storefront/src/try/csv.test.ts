// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { distinctHeaders, parseCsv, separatorOf } from './csv.js';

describe('reading a CSV file', () => {
    it('names the row where a quote opens and never closes, rather than reading the rest as one field', () => {
        expect(() => parseCsv('name,price\nBoot,1\n"Hat,2\nCap,3\n')).toThrow(
            'A quote that opens a field on row 3 is never closed, so the rest of the file would read as one field. Close the quote or take it out, then choose the file again.'
        );
        // Counted by row, as the page names rows, though an earlier field spans two lines.
        expect(() => parseCsv('name,price\n"Two\nlines",1\n"Open,2\n')).toThrow('on row 3 ');
    });

    it('reads a header and its rows', () => {
        expect(parseCsv('name,price\nBoot,$10\nHat,$5\n')).toEqual({
            headers: ['name', 'price'],
            rows: [
                ['Boot', '$10'],
                ['Hat', '$5'],
            ],
            labels: ['row 2', 'row 3'],
        });
    });

    it('keeps a separator, a line break and a doubled quote inside quotes', () => {
        const table = parseCsv(
            'name,description\n"Boot, tall","Waxed\nleather, ""best"" seller"\n'
        );
        expect(table.rows).toEqual([['Boot, tall', 'Waxed\nleather, "best" seller']]);
    });

    it('reads line endings of either style, and a file with no final line break', () => {
        expect(parseCsv('a,b\r\n1,2\r\n3,4').rows).toEqual([
            ['1', '2'],
            ['3', '4'],
        ]);
    });

    it('drops a byte order mark before a first header, quoted or not', () => {
        expect(parseCsv('\uFEFF"name",price\nBoot,1').headers).toEqual(['name', 'price']);
        expect(parseCsv('\uFEFFname,price\nBoot,1').headers).toEqual(['name', 'price']);
    });

    it('keeps a quote inside a field that does not start with one as written', () => {
        expect(parseCsv('name,size\nBoot,12" tall\n').rows).toEqual([['Boot', '12" tall']]);
    });

    it('keeps a last row that ends in an empty cell with no final line break', () => {
        const table = parseCsv('name,price,brand\nBoot,1,');
        expect(table.rows).toEqual([['Boot', '1', '']]);
        expect(table.labels).toEqual(['row 2']);
    });

    it('pads a short row and cuts a long one to the headers', () => {
        expect(parseCsv('a,b,c\n1\n1,2,3,4').rows).toEqual([
            ['1', '', ''],
            ['1', '2', '3'],
        ]);
    });

    it('drops blank rows', () => {
        expect(parseCsv('a,b\n1,2\n\n,\n3,4\n').rows).toHaveLength(2);
    });

    it('reads a semicolon or a tab as the separator when the header uses it', () => {
        expect(separatorOf('name;price;brand\nBoot;12,50;Acme')).toBe(';');
        expect(separatorOf('name\tprice\nBoot\t12')).toBe('\t');
        expect(separatorOf('"name, full";price\nBoot;1')).toBe(';');
        expect(parseCsv('name;price\nBoot;12,50').rows).toEqual([['Boot', '12,50']]);
    });

    it('trims the spaces around a value', () => {
        expect(parseCsv(' name , price \n Boot , 10 ').rows).toEqual([['Boot', '10']]);
    });

    it('labels each row as a spreadsheet numbers it, blank lines included', () => {
        expect(parseCsv('a,b\n1,2\n\n,\n3,4\n').labels).toEqual(['row 2', 'row 5']);
    });

    it('names a blank header for its place and counts a repeated one', () => {
        expect(distinctHeaders(['Price', '', 'Price', ' Price '])).toEqual([
            'Price',
            'Column 2',
            'Price (2)',
            'Price (3)',
        ]);
        expect(parseCsv('Price,Price\n1,2\n').headers).toEqual(['Price', 'Price (2)']);
    });
});
