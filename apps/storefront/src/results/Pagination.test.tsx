import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { Pagination } from './Pagination.jsx';

/*
 * The way between pages. A step that goes nowhere is off rather than disabled, so a keyboard that
 * reaches it keeps its place and a screen reader hears it is unavailable, as with every off button
 * in the design kit.
 */

describe('the pages of results', () => {
    it('keeps Previous on the first page in reach, marked off, and goes nowhere when it is pressed', async () => {
        const onPage = vi.fn();
        render(<Pagination page={1} totalPages={3} onPage={onPage} />);
        const previous = screen.getByRole('button', { name: 'Previous' });
        expect(previous).toHaveAttribute('aria-disabled', 'true');
        expect(previous).toBeEnabled();
        await userEvent.tab();
        expect(previous).toHaveFocus();
        await userEvent.keyboard('{Enter}');
        expect(onPage).not.toHaveBeenCalled();
    });

    it('keeps Next on the last page in reach, marked off, and goes nowhere when it is pressed', async () => {
        const onPage = vi.fn();
        render(<Pagination page={3} totalPages={3} onPage={onPage} />);
        const next = screen.getByRole('button', { name: 'Next' });
        expect(next).toHaveAttribute('aria-disabled', 'true');
        expect(next).toBeEnabled();
        next.focus();
        expect(next).toHaveFocus();
        await userEvent.keyboard('{Enter}');
        await userEvent.click(next);
        expect(onPage).not.toHaveBeenCalled();
        await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
        expect(onPage).toHaveBeenCalledWith(2);
    });

    it('draws each step as the kit draws a button', () => {
        render(<Pagination page={2} totalPages={3} onPage={() => undefined} />);
        for (const button of screen.getAllByRole('button')) {
            expect(button).toHaveClass('dk-button');
        }
    });

    it('keeps the first and last pages in reach past five pages, with a gap for each run left out', async () => {
        const onPage = vi.fn();
        render(<Pagination page={10} totalPages={20} onPage={onPage} />);
        const numbers = screen.getAllByRole('button', { name: /^Page \d+$/ });
        expect(numbers.map((button) => button.textContent)).toEqual(['1', '9', '10', '11', '20']);
        const row = numbers[0]?.parentElement;
        expect(row).toHaveClass('dk-page-numbers');
        // The kit draws the numbers that are the row's own children.
        for (const button of numbers) expect(button.parentElement).toBe(row);
        expect(Array.from(row?.children ?? [], (child) => child.textContent)).toEqual([
            '1',
            'Pages 2 to 8 skipped',
            '9',
            '10',
            '11',
            'Pages 12 to 19 skipped',
            '20',
        ]);
        await userEvent.click(screen.getByRole('button', { name: 'Page 20' }));
        expect(onPage).toHaveBeenCalledWith(20);
        await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
        expect(onPage).toHaveBeenLastCalledWith(1);
    });

    it('names the one page a gap leaves out', () => {
        render(<Pagination page={4} totalPages={7} onPage={() => undefined} />);
        expect(screen.getByText('Page 2 skipped')).toHaveClass('dk-visually-hidden');
        expect(screen.getByText('Page 2 skipped').parentElement).toHaveClass('dk-page-gap');
        expect(screen.getByText('Page 6 skipped')).toBeInTheDocument();
    });

    it.each([1, 10, 20])('marks page %i alone as the current one', (page) => {
        render(<Pagination page={page} totalPages={20} onPage={() => undefined} />);
        const current = screen
            .getAllByRole('button')
            .filter((button) => button.hasAttribute('aria-current'));
        expect(current).toEqual([screen.getByRole('button', { name: `Page ${page}` })]);
        expect(current[0]).toHaveAttribute('aria-current', 'page');
    });

    it('shows the way back from a page past the last, with no number marked as current', () => {
        render(<Pagination page={999} totalPages={20} onPage={() => undefined} />);
        const numbers = screen.getAllByRole('button', { name: /^Page \d+$/ });
        expect(numbers.map((button) => button.textContent)).toEqual(['1', '19', '20']);
        for (const button of numbers) expect(button).not.toHaveAttribute('aria-current');
    });

    it.each([
        { from: 10, to: 11 },
        { from: 10, to: 20 },
        { from: 4, to: 1 },
    ])('keeps focus on page $to when it is pressed from page $from', async ({ from, to }) => {
        const Pages = () => {
            const [page, setPage] = useState(from);
            return <Pagination page={page} totalPages={20} onPage={setPage} />;
        };
        render(<Pages />);
        const pressed = screen.getByRole('button', { name: `Page ${to}` });
        await userEvent.click(pressed);
        expect(pressed).toHaveAttribute('aria-current', 'page');
        expect(pressed).toHaveFocus();
    });
});
