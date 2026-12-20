import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { jasonbyLayout } from '../jasonby/Jasonby.jsx';
import { jasonbyRoom } from '../jasonby/Rooms.jsx';
import { jacket } from '../test/jacket.js';
import { PageTop } from './PageTop.jsx';
import type { Layout, MastheadPieces, ProductPieces, ResultsPieces, ToolPieces } from './parts.js';
import { ViewerRoom, ViewerSwitch } from './ViewerSwitch.jsx';

/*
 * Every piece the store hands each region, in the order Jasonby's is read. Each list holds a name
 * for every piece its type has, so a new one does not compile until it is given a place here.
 */
const MASTHEAD: Readonly<Record<keyof MastheadPieces, 1>> = { brand: 1, categories: 1, search: 1 };
const TOOLS: Readonly<Record<keyof ToolPieces, 1>> = { viewer: 1, explain: 1, rules: 1, tour: 1 };
const RESULTS: Readonly<Record<keyof ResultsPieces, 1>> = {
    trail: 1,
    heading: 1,
    filters: 1,
    filterKinds: 1,
    sort: 1,
    chips: 1,
    explain: 1,
    rules: 1,
    edit: 1,
    products: 1,
};
/** The product itself and the color it leads with are values and no pieces. */
const PRODUCT: Readonly<Record<Exclude<keyof ProductPieces, 'product' | 'lead'>, 1>> = {
    back: 1,
    summary: 1,
    description: 1,
    sizes: 1,
    rail: 1,
};

/** The named pieces, each marked so it can be told in what a region returns. */
const marked = (names: readonly string[]): Record<string, ReactNode> =>
    Object.fromEntries(names.map((name) => [name, <i key={name} id={name} />]));

/** The marked pieces in what a region returned, in the order read, one drawn twice named twice. */
const read = (returned: ReactNode): string[] =>
    [...renderToStaticMarkup(returned).matchAll(/<i id="(\w+)">/g)].map(([, name = '']) => name);

describe.each([
    [
        'masthead',
        Object.keys(MASTHEAD),
        (names: readonly string[]) =>
            jasonbyLayout.masthead?.({ brand: undefined, ...marked(names) }),
    ],
    [
        'tools',
        Object.keys(TOOLS),
        (names: readonly string[]) => jasonbyLayout.tools?.(marked(names)),
    ],
    [
        'results',
        Object.keys(RESULTS),
        (names: readonly string[]) => {
            // The kinds of filter are a list, so it holds one, whose choices are the mark.
            const { filterKinds, ...pieces } = marked(names);
            return jasonbyLayout.results?.({
                products: undefined,
                ...pieces,
                ...(filterKinds !== undefined && {
                    filterKinds: [{ name: 'color', title: 'Color', choices: filterKinds }],
                }),
            });
        },
    ],
    [
        'product',
        Object.keys(PRODUCT),
        (names: readonly string[]) =>
            jasonbyLayout.product?.({
                product: jacket,
                lead: 'Rust',
                back: undefined,
                summary: undefined,
                description: undefined,
                sizes: undefined,
                ...marked(names),
            }),
    ],
])("the %s of Jasonby's layout", (_, order, arrange) => {
    it('draws each piece once, in the order it is read', () => {
        expect(read(arrange(order))).toEqual(order);
    });

    it('leaves the others where they were when a piece is absent', () => {
        for (const absent of order) {
            const rest = order.filter((name) => name !== absent);
            expect(read(arrange(rest)), `without ${absent}`).toEqual(rest);
        }
    });
});

/** Each design's layout, by the name the "Demo design" bar gives the design. */
const LAYOUTS: Readonly<Record<string, Layout>> = { Jasonby: jasonbyLayout };

/** Every piece each region is handed, drawn by a layout, or nothing where it leaves the region. */
const REGIONS: Readonly<
    Record<
        'masthead' | 'tools' | 'results' | 'product',
        readonly [
            names: readonly string[],
            draw: (layout: Layout, pieces: Record<string, ReactNode>) => ReactNode,
        ]
    >
> = {
    masthead: [
        Object.keys(MASTHEAD),
        (layout, pieces) => layout.masthead?.({ brand: undefined, ...pieces }),
    ],
    tools: [Object.keys(TOOLS), (layout, pieces) => layout.tools?.(pieces)],
    results: [
        // The kinds of filter are the one piece a layout may leave, since the drawer holds them too.
        Object.keys(RESULTS).filter((name) => name !== 'filterKinds'),
        (layout, { filterKinds: _, ...pieces }) =>
            layout.results?.({ products: undefined, ...pieces }),
    ],
    product: [
        Object.keys(PRODUCT),
        (layout, pieces) =>
            layout.product?.({
                product: jacket,
                lead: 'Rust',
                back: undefined,
                summary: undefined,
                description: undefined,
                sizes: undefined,
                ...pieces,
            }),
    ],
};

describe.each(Object.entries(LAYOUTS))('the layout of %s', (_, layout) => {
    it.each(Object.entries(REGIONS))('draws every piece of the %s once', (__, [names, draw]) => {
        const drawn = draw(layout, marked(names));
        if (drawn === undefined) return;
        expect(read(drawn).sort()).toEqual([...names].sort());
    });
});

/** The top of a page with Jasonby's layout, given what the test is about. */
const top = (given: Partial<Parameters<typeof PageTop>[0]>) =>
    render(<PageTop home="./" brand="Another shop" layout={jasonbyLayout} {...given} />, {
        wrapper: StatusProvider,
    });

describe('the top of a page that arranges it', () => {
    it('keeps every control out of reach while the store is on its way, the links aside', () => {
        const { container } = top({ waiting: true, room: jasonbyRoom });
        const controls = [...container.querySelectorAll('a, button, input, select')];
        expect(controls.some((control) => control.matches('input'))).toBe(true);
        const reached = controls.filter((control) => !control.closest('[inert]'));
        expect(reached.length).toBeGreaterThan(0);
        expect(reached.filter((control) => !control.matches('a'))).toEqual([]);
    });

    it('offers no section for switches where it has none to show', () => {
        top({ pieces: { search: 'a field', categories: 'tabs' } });
        expect(screen.queryByRole('region', { name: 'Demo' })).toBeNull();
        expect(screen.getByRole('banner')).toHaveTextContent('Another shoptabsa field');
    });

    it('names the section for the switches it has', () => {
        top({ pieces: { rules: <button type="button">Rules</button> } });
        expect(screen.getByRole('region', { name: 'Demo' })).toHaveTextContent('Rules');
    });
});

describe('the room of the viewer switch', () => {
    it('is drawn as the switch is for a guest, as each visit starts', () => {
        expect(renderToStaticMarkup(<ViewerRoom />)).toBe(
            renderToStaticMarkup(<ViewerSwitch group="guest" onChange={() => undefined} />)
        );
    });
});
