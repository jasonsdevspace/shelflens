import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { regionSaying } from '../test/dom.js';
import { LoadFailure } from './LoadFailure.jsx';

/*
 * What a page says when what it asked for did not arrive, in the design kit's callout for
 * something that went wrong.
 */

describe('a failure to load', () => {
    it('says what failed as an alert that holds the message alone, with the way on below it', async () => {
        render(<LoadFailure what="The products" reason="a 500" onRetry={() => undefined} />);
        // The tone is said in words too, so it is not told by its color alone.
        const alert = await regionSaying(
            'alert',
            /^Error: ?The products could not be loaded\. Try again, and if it keeps happening, reload the page\.$/
        );
        expect(within(alert).queryByRole('button')).toBeNull();
        const callout = alert.closest<HTMLElement>('.dk-callout');
        if (!callout) throw new Error('expected the alert in a callout');
        expect(callout).toHaveClass('dk-callout-danger');
        expect(
            within(callout).getByRole('button', { name: 'Try again' }).parentElement
        ).toHaveClass('dk-callout-actions');
    });

    it('says the same alert where what failed is the page’s heading, which takes no focus', async () => {
        render(
            <LoadFailure what="The products" reason="a 500" onRetry={() => undefined} heading />
        );
        const alert = await regionSaying(
            'alert',
            /^Error: ?The products could not be loaded\. Try again, and if it keeps happening, reload the page\.$/
        );
        expect(screen.getAllByRole('alert')).toEqual([alert]);
        const heading = within(alert).getByRole('heading', { level: 1 });
        expect(heading).toHaveTextContent(/^The products could not be loaded\.$/);
        expect(heading).not.toHaveAttribute('tabindex');
    });

    it('says nothing aloud where focus moves to it, which reads it already', () => {
        render(
            <LoadFailure
                what="The products"
                reason="a 500"
                onRetry={() => undefined}
                announce={false}
            />
        );
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByText(/could not be loaded/).closest('.dk-callout')).toHaveClass(
            'dk-callout-danger'
        );
    });
});
