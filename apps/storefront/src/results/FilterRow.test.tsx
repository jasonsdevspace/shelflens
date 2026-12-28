import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FilterRow } from './FilterRow.jsx';

const kind = (name: string) => ({ name, title: name, chosen: 0, choices: `${name} choices` });
const row = (...names: string[]) => (
    <FilterRow filters={null} filterKinds={names.map(kind)} sort={null} chips={null} />
);

describe('the row of filters', () => {
    it('keeps the button of a kind an answer leaves out until focus leaves the row', () => {
        const { rerender } = render(row('Color', 'Rating'));
        act(() => screen.getByRole('button', { name: 'Color' }).focus());
        rerender(row('Color'));
        expect(screen.getByRole('button', { name: 'Rating' })).toBeInTheDocument();
        expect(document.querySelector('[aria-label="Filter by rating"]')).toHaveTextContent(
            'Nothing to choose'
        );
        act(() => screen.getByRole('button', { name: 'Color' }).blur());
        expect(screen.queryByRole('button', { name: 'Rating' })).toBeNull();
    });
});
