import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import { Footer } from './Portfolio.jsx';

afterEach(() => {
    localStorage.clear();
});

describe("the footer's theme switch", () => {
    it('keeps the choice made as the footer is drawn again, where React attaches it twice', async () => {
        const draw = (onTry: boolean) => (
            <StrictMode>
                <Footer onTry={onTry} />
            </StrictMode>
        );
        const { rerender, unmount } = render(draw(false));
        expect(screen.getAllByRole('radiogroup', { name: 'Theme' })).toHaveLength(1);
        await userEvent.click(screen.getByRole('radio', { name: 'Dark' }));
        rerender(draw(true));
        expect(screen.getByRole('radio', { name: 'Dark' })).toBeChecked();
        expect(localStorage.getItem('theme')).toBe('dark');
        unmount();
        expect(screen.queryByRole('radiogroup')).toBeNull();
    });
});
