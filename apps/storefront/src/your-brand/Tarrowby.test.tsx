import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Banner, TarrowbyLogo } from './Tarrowby.jsx';

const shelfLens = { href: '/shelflens/', words: 'See this page as ShelfLens' };
const linkBack = () => screen.getByRole('link', { name: shelfLens.words });

/** Goes to an address as the store does, by the history and the event the browser's back sends. */
const goTo = (address: string) =>
    act(() => {
        window.history.pushState(null, '', address);
        window.dispatchEvent(new PopStateEvent('popstate'));
    });

afterEach(() => window.history.replaceState(null, '', '/'));

describe("Tarrowby's logo", () => {
    it('is read as the one word, with the drawing for the eye alone', () => {
        render(
            <a href="./">
                <TarrowbyLogo />
            </a>
        );
        const link = screen.getByRole('link');
        expect(link).toHaveAccessibleName('Tarrowby');
        const drawing = link.querySelector('svg');
        expect(drawing).toHaveAttribute('aria-hidden', 'true');
        expect(drawing).toHaveAttribute('focusable', 'false');
    });
});

describe('the line above the results', () => {
    it("says the brand's line, that it is made up, and the way to ShelfLens", () => {
        const { container } = render(<Banner otherLook={shelfLens} />);
        expect(container).toHaveTextContent(
            /^Kit for wet fields and long walks\. Tarrowby is a made-up brand\. See this page as ShelfLens$/
        );
    });

    it('is read in its place, as no live region', () => {
        const { container } = render(<Banner otherLook={shelfLens} />);
        expect(container.querySelector('[role], [aria-live]')).toBeNull();
    });

    it('leads back on the search in the address, and follows it as the visitor changes it', () => {
        goTo('/?q=jacket&brand=Ridgeback&product=SL-00141');
        render(<Banner otherLook={shelfLens} />);
        expect(linkBack()).toHaveAttribute(
            'href',
            '/shelflens/?q=jacket&brand=Ridgeback&product=SL-00141'
        );
        goTo('/?q=boot&sort=price-asc&page=2&explain=1&rules=1');
        expect(linkBack()).toHaveAttribute(
            'href',
            '/shelflens/?q=boot&sort=price-asc&page=2&explain=1&rules=1'
        );
        goTo('/');
        expect(linkBack()).toHaveAttribute('href', '/shelflens/');
    });
});
