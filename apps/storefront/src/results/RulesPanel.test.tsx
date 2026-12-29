import type { Rule } from '@jasonsdevspace/shelflens';
import { createMemoryRuleStore, receiveRules, VERSION_HEADER } from '@shelflens/api';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { alertSaying, nth, regionSaying } from '../test/dom.js';
import { RulesPanel, type RulesPanelProps } from './RulesPanel.jsx';
import { onlyUnderRelevance } from './setAside.js';
import { useRulesEditor } from './useRulesEditor.js';

/*
 * The panel on its own, over the rules path of a small host: the shipped
 * rules, a memory store for the saved set, and a check that refuses one
 * SKU the way the engine would.
 */

const shipped = [
    {
        id: 'featured-jackets',
        name: 'Featured jackets',
        when: { queries: ['jacket'] },
        pin: ['SL-1'],
    },
    {
        id: 'all-boots',
        when: { queries: ['boot', 'boots'], filter: { attribute: 'category', value: 'boots' } },
        active: { from: '2024-01-01' },
        hide: ['SL-7'],
    },
];
const products = [
    { sku: 'SL-1', name: 'Ridge Jacket' },
    { sku: 'SL-2', name: 'Trail Jacket' },
    { sku: 'SL-3', name: 'Rain Jacket' },
];
const brands = ['Ridgeback', 'Northline'];

let store = createMemoryRuleStore();
let posted: unknown[] = [];

beforeEach(() => {
    store = createMemoryRuleStore();
    posted = [];
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const body = request.method === 'POST' ? await request.text() : undefined;
        if (body) posted.push(JSON.parse(body));
        const receipt = await receiveRules({ method: request.method, body }, store, {
            shipped,
            check: (rules) => {
                for (const rule of rules) {
                    if (rule.pin?.includes('SL-404'))
                        throw new Error('no product has the SKU SL-404');
                }
            },
        });
        if (receipt.status === 200) return Response.json(receipt.body);
        if (receipt.status === 204) {
            return new Response(null, {
                status: 204,
                headers: receipt.changed ? { [VERSION_HEADER]: 'cat+rules.abcd' } : {},
            });
        }
        return Response.json(
            { errors: [{ message: receipt.message }] },
            { status: receipt.status }
        );
    });
});

afterEach(() => {
    vi.unstubAllGlobals();
});

/**
 * The page's side of the panel: the editor, a store revision that counts up on
 * each change the panel announces, as the page's own does, and once more for
 * every change made elsewhere. The draft goes to a spy as it changes.
 */
const Host = ({
    props,
    shown,
    elsewhere,
    enabled,
    onStoreChanged,
    onDraft,
}: {
    readonly props: Partial<RulesPanelProps>;
    readonly shown: RulesPanelProps['products'];
    readonly elsewhere: number;
    readonly enabled: boolean;
    readonly onStoreChanged: () => void;
    readonly onDraft: (draft: readonly Rule[] | undefined) => void;
}) => {
    const [announced, setAnnounced] = useState(0);
    const counted = useRef(0);
    const changed = () => {
        onStoreChanged();
        counted.current += 1;
        setAnnounced(counted.current);
        return counted.current + elsewhere;
    };
    const editor = useRulesEditor({
        rulesUrl: 'http://store.test/rules',
        onStoreChanged: changed,
        storeRevision: announced + elsewhere,
        enabled,
        phrase: 'jacket',
    });
    const { draft } = editor;
    useEffect(() => {
        onDraft(draft);
    }, [draft, onDraft]);
    if (!enabled) return null;
    return (
        <RulesPanel
            editor={editor}
            phrase="jacket"
            applied={['featured-jackets']}
            brands={brands}
            setAside={[]}
            {...props}
            products={shown}
        />
    );
};

/** The draft the panel last handed on, which a test of a draft needs to have arrived. */
const lastDraft = (onDraft: Mock<(draft: readonly Rule[] | undefined) => void>) => {
    const draft = onDraft.mock.lastCall?.[0];
    if (!draft) throw new Error('expected the panel to hand on a draft');
    return draft;
};

const open = (props: Partial<RulesPanelProps> = {}) => {
    const onDraft = vi.fn<(draft: readonly Rule[] | undefined) => void>();
    const onStoreChanged = vi.fn();
    const all = props;
    const host = (shown: RulesPanelProps['products'], elsewhere = 0, enabled = true) => (
        <Host
            props={all}
            shown={shown}
            elsewhere={elsewhere}
            enabled={enabled}
            onStoreChanged={onStoreChanged}
            onDraft={onDraft}
        />
    );
    const shown = render(host(props.products ?? products));
    return {
        user: userEvent.setup(),
        onDraft,
        onStoreChanged,
        rerender: (next: RulesPanelProps['products']) => shown.rerender(host(next)),
        /** The store was built again by something other than the panel. */
        storeBuiltAgain: (times: number) => shown.rerender(host(props.products ?? products, times)),
        /** The page closed the panel, and opened it again. */
        closePanel: () => shown.rerender(host(props.products ?? products, 0, false)),
        reopenPanel: () => shown.rerender(host(props.products ?? products, 0, true)),
        unmount: shown.unmount,
    };
};

describe('the rules panel', () => {
    it('lists the rules that fire on the search, with every rule a press away', async () => {
        const { user } = open();
        const applying = await screen.findByRole('list', { name: 'Rules that apply' });
        expect(within(applying).getAllByRole('button')).toHaveLength(1);
        expect(applying).toHaveTextContent('Featured jackets');
        expect(applying).toHaveTextContent('Pins 1 product');
        await user.click(screen.getByRole('button', { name: 'Show every rule' }));
        const every = screen.getByRole('list', { name: 'Every rule' });
        expect(within(every).getAllByRole('button')).toHaveLength(2);
        expect(every).toHaveTextContent('Hides 1 product');
    });

    it('says a search is needed before any rule can apply', async () => {
        open({ phrase: undefined, applied: [] });
        expect(await screen.findByText(/A rule applies to a search/)).toBeInTheDocument();
        expect(screen.queryByRole('list', { name: 'Rules that apply' })).toBeNull();
    });

    it('marks each rule the sort set aside, and says nothing of the others', async () => {
        open({ setAside: ['featured-jackets'] });
        const applying = await screen.findByRole('list', { name: 'Rules that apply' });
        expect(within(applying).getByRole('button')).toHaveTextContent(
            /Featured jackets.*Set aside by this sort/
        );
        expect(screen.queryByRole('button', { name: 'Sort by relevance' })).toBeNull();
    });

    it('marks no rule when the sort set none aside', async () => {
        open();
        const applying = await screen.findByRole('list', { name: 'Rules that apply' });
        expect(applying).not.toHaveTextContent('Set aside by this sort');
    });

    it('hands up a draft of the whole set as soon as the new rule is sound', async () => {
        const { user, onDraft } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        expect(screen.getByRole('textbox', { name: 'Search words' })).toHaveValue('jacket');
        // Nothing yet: the rule names no product.
        expect(onDraft).toHaveBeenLastCalledWith(undefined);
        await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Trail first');
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        const draft = lastDraft(onDraft);
        expect(draft.map((rule) => rule.id)).toEqual([
            'featured-jackets',
            'all-boots',
            expect.stringMatching(/^jacket-/),
        ]);
        // Without a name until it is saved, so typing one never asks for another preview.
        expect(draft[2]).toEqual({
            id: draft[2]?.id,
            when: { queries: ['jacket'] },
            pin: ['SL-2'],
        });
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveAccessibleDescription(
            /Trail Jacket/
        );
    });

    it('describes a boost by brand with the weight its step means', async () => {
        const { user, onDraft } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.click(screen.getByRole('radio', { name: /^Boost/ }));
        await user.selectOptions(screen.getByRole('combobox', { name: 'On' }), 'brand');
        await user.selectOptions(screen.getByRole('combobox', { name: 'Brand' }), 'Northline');
        await user.selectOptions(screen.getByRole('combobox', { name: 'How much' }), '2');
        const draft = lastDraft(onDraft);
        expect(draft[2]?.boost).toEqual([
            { attribute: { name: 'brand', value: 'Northline' }, weight: 2 },
        ]);
    });

    it('says what is missing above the field, once a save is tried, and puts focus there', async () => {
        const { user, onDraft } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.clear(screen.getByRole('textbox', { name: 'Search words' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-9');
        expect(screen.queryByText(/No product on this page/)).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        expect(screen.getByRole('textbox', { name: 'Search words' })).toHaveFocus();
        // The hint stays while the problem shows, since it says how to put the problem right. The
        // test's DOM drops the space after the hidden "Error:", which a browser reads.
        const words = screen.getByRole('textbox', { name: 'Search words' });
        expect(words).toHaveAccessibleDescription(
            /^Separate alternatives with commas, like jacket, jackets Error: ?Say which searches this rule applies to, like jacket, jackets\.$/
        );
        expect(words).toHaveAttribute('aria-invalid', 'true');
        // Above the field, so a phone's keyboard never covers it.
        const problem = screen.getByText(/^Say which searches this rule applies to/);
        expect(problem.compareDocumentPosition(words)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveAccessibleDescription(
            /Error: ?“SL-9” is not the code of a product the results have shown\. Choose a product from the list\./
        );
        expect(posted).toEqual([]);
        expect(onDraft).toHaveBeenLastCalledWith(undefined);
    });

    it('says a product the results have not shown on the field that names it, and on no other', async () => {
        const { user } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        await user.click(screen.getByRole('button', { name: 'Add another product' }));
        await user.type(screen.getByRole('combobox', { name: 'Another product' }), 'SL-9');
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const first = screen.getByRole('combobox', { name: 'Product' });
        const another = screen.getByRole('combobox', { name: 'Another product' });
        expect(another).toHaveAttribute('aria-invalid', 'true');
        expect(another).toHaveAccessibleDescription(/Error: ?“SL-9” is not the code of a product/);
        expect(another).toHaveFocus();
        expect(first).not.toHaveAttribute('aria-invalid');
        expect(first).not.toHaveAccessibleDescription(/Error:/);
        // The product's name stays below the field, so the field never moves as a SKU is typed.
        expect(first).toHaveAccessibleDescription(/Trail Jacket/);
    });

    it('draws its fields as the kit draws a field', async () => {
        const { user } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        expect(screen.getByRole('textbox', { name: 'Name' })).toHaveClass('dk-input');
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveClass('dk-input');
        expect(screen.getByText('Name', { selector: 'label' })).toHaveClass('dk-field-label');
    });

    it('saves the set, says the new store version, and lists the saved rule', async () => {
        const { user, onStoreChanged } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Trail first');
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const saved = await regionSaying(
            'status',
            /^Rule saved\. The store is now version rules\.abcd\.$/
        );
        // News, said politely in the kit's callout for it.
        expect(saved.closest('.dk-callout')).not.toHaveClass('dk-callout-danger');
        expect(onStoreChanged).toHaveBeenCalledTimes(1);
        expect(posted).toHaveLength(1);
        expect(await store.current()).toHaveLength(3);
        // Whether it applies is the engine's word, which the next search brings. It is listed.
        await user.click(screen.getByRole('button', { name: 'Show every rule' }));
        expect(screen.getByRole('list', { name: 'Every rule' })).toHaveTextContent('Trail first');
        expect(screen.getByRole('button', { name: 'Discard your rules' })).toBeInTheDocument();
    });

    it('repeats the host’s words when it refuses a save, and keeps the form open', async () => {
        // The panel refuses a SKU the page has not shown before it asks the host, so SL-404 is on
        // the page.
        const { user, onStoreChanged } = open({
            products: [...products, { sku: 'SL-404', name: 'Lost Jacket' }],
        });
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-404');
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const refused = await alertSaying('no product has the SKU SL-404');
        expect(refused.closest('.dk-callout')).toHaveClass('dk-callout-danger');
        expect(posted).toHaveLength(1);
        expect(onStoreChanged).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Save rule' })).toBeInTheDocument();
    });

    it('edits an existing rule in place and removes it', async () => {
        const { user, onDraft, onStoreChanged } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Featured jackets');
        expect(screen.getByRole('radio', { name: /^Pin/ })).toBeChecked();
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-1');
        await user.click(screen.getByRole('button', { name: 'Add another product' }));
        await user.type(screen.getByRole('combobox', { name: 'Another product' }), 'SL-3');
        const draft = lastDraft(onDraft);
        expect(draft.map((rule) => rule.id)).toEqual(['all-boots', 'featured-jackets']);
        expect(draft[1]?.pin).toEqual(['SL-1', 'SL-3']);

        await user.click(screen.getByRole('button', { name: 'Remove rule' }));
        await regionSaying('status', 'Rule removed. The store is now version');
        expect((await store.current())?.map((rule) => rule.id)).toEqual(['all-boots']);
        expect(onStoreChanged).toHaveBeenCalledTimes(1);
        expect(screen.getByText('No rule applies to “jacket”.')).toBeInTheDocument();
    });

    it('keeps the parts of a rule it cannot edit, and says so', async () => {
        const { user, onDraft } = open({
            phrase: 'boots',
            applied: ['all-boots'],
            products: [{ sku: 'SL-7', name: 'Mud Boot' }],
        });
        await user.click(await screen.findByRole('button', { name: /all-boots/ }));
        const keptWords =
            'This rule also applies whenever the category "boots" is chosen, whatever the search. Either way, it applies from 2024-01-01. This form does not change that.';
        // Read with the searches, since both say when the rule applies, after the field's own hint.
        expect(screen.getByText(keptWords).closest('[role="status"], [role="alert"]')).toBeNull();
        expect(screen.getByRole('textbox', { name: 'Search words' })).toHaveAccessibleDescription(
            `Separate alternatives with commas, like jacket, jackets ${keptWords}`
        );
        await user.type(screen.getByRole('textbox', { name: 'Name' }), 'No boots');
        const kept = {
            id: 'all-boots',
            when: { queries: ['boot', 'boots'], filter: { attribute: 'category', value: 'boots' } },
            active: { from: '2024-01-01' },
            hide: ['SL-7'],
        };
        const draft = lastDraft(onDraft);
        expect(draft.find((rule) => rule.id === 'all-boots')).toEqual(kept);
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', 'Rule saved');
        expect((await store.current())?.find((rule) => rule.id === 'all-boots')).toEqual({
            ...kept,
            name: 'No boots',
        });
    });

    it.each([
        ['its own', 1.4, '1.4×, as it is'],
        ['a named', 2, '2×, a lot'],
    ])('keeps %s strength when another action is tried and left', async (_which, weight, label) => {
        await store.replace([
            {
                id: 'strong',
                name: 'Strong',
                when: { queries: ['jacket'] },
                boost: [{ ids: ['SL-1'], weight }],
            },
        ]);
        const { user, onDraft } = open();
        await user.click(await screen.findByRole('button', { name: 'Show every rule' }));
        await user.click(await screen.findByRole('button', { name: /Strong/ }));
        await user.click(screen.getByRole('radio', { name: /^Bury/ }));
        await user.click(screen.getByRole('radio', { name: /^Boost/ }));
        expect(screen.getByRole('combobox', { name: 'How much' })).toHaveDisplayValue(label);
        expect(lastDraft(onDraft)[0]?.boost?.[0]?.weight).toBe(weight);
    });

    it('says under How much that a boost or a bury applies only under relevance', async () => {
        const { user } = open({
            phrase: 'boots',
            applied: ['all-boots'],
            products: [{ sku: 'SL-7', name: 'Mud Boot' }],
        });
        await user.click(await screen.findByRole('button', { name: /all-boots/ }));
        const said = onlyUnderRelevance('boost');
        expect(screen.queryByText(said)).toBeNull();
        await user.click(screen.getByRole('radio', { name: /^Boost/ }));
        expect(screen.getByRole('combobox', { name: 'How much' })).toHaveAccessibleDescription(
            said
        );
        await user.click(screen.getByRole('radio', { name: /^Bury/ }));
        expect(screen.getByRole('combobox', { name: 'How much' })).toHaveAccessibleDescription(
            onlyUnderRelevance('bury')
        );
        // A pin or a hide is not about a score, so it is told nothing.
        await user.click(screen.getByRole('radio', { name: /^Pin/ }));
        expect(screen.queryByText(/applies only under/)).toBeNull();
    });

    it('says it for a rule with no category filter as well', async () => {
        const { user } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        await user.click(screen.getByRole('radio', { name: /^Boost/ }));
        expect(screen.getByRole('combobox', { name: 'How much' })).toHaveAccessibleDescription(
            onlyUnderRelevance('boost')
        );
    });

    it('lists what the engine applied, not what the words suggest', async () => {
        // The engine stems "jackets" to "jacket" and applies the rule. The panel takes its word.
        open({ phrase: 'Jackets', applied: ['featured-jackets'] });
        expect(await screen.findByRole('list', { name: 'Rules that apply' })).toHaveTextContent(
            'Featured jackets'
        );
    });

    it('still names a product the preview has just hidden', async () => {
        const { user, onDraft, rerender } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.click(screen.getByRole('radio', { name: /^Hide/ }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        expect(onDraft.mock.lastCall?.[0]).toBeDefined();
        // The preview answers without SL-2, so the page no longer shows it.
        rerender(products.filter((product) => product.sku !== 'SL-2'));
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', 'Rule saved.');
        expect((await store.current())?.map((rule) => rule.hide)).toContainEqual(['SL-2']);
    });

    it('opens a saved hide rule whose product the page cannot show', async () => {
        const { user, onDraft } = open({ phrase: 'boots', applied: ['all-boots'], products: [] });
        await user.click(await screen.findByRole('button', { name: /all-boots/ }));
        await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Still hidden');
        const draft = lastDraft(onDraft);
        expect(draft.find((rule) => rule.id === 'all-boots')?.hide).toEqual(['SL-7']);
    });

    it('hands on no draft while the panel is closed, and the rule again as it opens', async () => {
        const { user, onDraft, closePanel, reopenPanel } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        expect(onDraft.mock.lastCall?.[0]).toBeDefined();
        closePanel();
        expect(onDraft).toHaveBeenLastCalledWith(undefined);
        reopenPanel();
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-2');
        await waitFor(() => expect(lastDraft(onDraft).at(-1)).toMatchObject({ pin: ['SL-2'] }));
    });

    /** Holds every read of the rules until the test lets it go, with the rest served as before. */
    const heldReads = () => {
        const host = globalThis.fetch;
        const reads: (() => void)[] = [];
        vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
            if ((init?.method ?? 'GET') === 'GET') {
                await new Promise<void>((land) => {
                    reads.push(land);
                });
            }
            return host(input, init);
        });
        return () => act(() => reads.splice(0).forEach((land) => land()));
    };
    /** A rule another tab saved, beside the ones the store ships. */
    const theirs = { id: 'theirs', when: { queries: ['coat'] }, pin: ['SL-3'] };

    it('saves and removes nothing from an opening until its read lands', async () => {
        const { user, onDraft, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
        closePanel();
        await store.replace([...shipped, theirs]);
        const land = heldReads();
        onDraft.mockClear();
        reopenPanel();
        for (const name of ['Save rule', 'Remove rule']) {
            await user.click(screen.getByRole('button', { name }));
            await alertSaying('The rules are being read again. Try again in a moment.');
        }
        expect(posted).toEqual([]);
        land();
        await waitFor(() => expect(onDraft.mock.lastCall?.[0]).toBeDefined());
        // Every preview asked for is of the rules as they are now.
        for (const [draft] of onDraft.mock.calls) {
            if (draft) expect(draft.map((rule) => rule.id)).toContain('theirs');
        }
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved/);
        expect((await store.current())?.map((rule) => rule.id)).toEqual([
            'all-boots',
            'theirs',
            'featured-jackets',
        ]);
    });

    it('reads the rules on an opening after a save that landed while it was closed', async () => {
        const { user, onStoreChanged, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        const host = globalThis.fetch;
        let land = () => {};
        vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
            const answer = await host(input, init);
            if (init?.method === 'POST') {
                await new Promise<void>((resolve) => {
                    land = resolve;
                });
            }
            return answer;
        });
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        closePanel();
        expect(onStoreChanged).not.toHaveBeenCalled();
        await waitFor(() => expect(posted).toHaveLength(1));
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
        land();
        await waitFor(() => expect(onStoreChanged).toHaveBeenCalled());
        await store.replace([{ ...theirs, when: { queries: ['jacket'] }, id: 'featured-jackets' }]);
        reopenPanel();
        await user.click(await screen.findByRole('button', { name: /featured-jackets/ }));
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-3');
    });

    it('says when the rules cannot be read for a kept rule, and saves it once they are', async () => {
        const { user, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        closePanel();
        const live = globalThis.fetch;
        vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
        reopenPanel();
        await alertSaying('The rules could not be loaded.');
        // In development, why, for whoever runs the host.
        expect(
            screen.getByText('the rules path did not answer with a set of rules')
        ).toBeInTheDocument();
        vi.stubGlobal('fetch', live);
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await waitFor(() =>
            expect(
                screen.getByText(/Nothing was saved\. The rules have not loaded\./)
            ).toBeInTheDocument()
        );
        expect(posted).toEqual([]);
        await user.click(
            nth(screen.getAllByRole('button', { name: 'Try again' }), 0, 'the title’s')
        );
        await waitFor(() => expect(screen.queryByText(/The rules could not be loaded/)).toBeNull());
        // Nor does the line beside the save, now that they are loaded.
        expect(screen.queryByText(/Nothing was saved/)).toBeNull();
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-2');
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved/);
    });

    /** A rule of the store's, open in the panel, with its rules gone and a save tried over them. */
    const openUnread = async () => {
        const panel = open();
        const { user } = panel;
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        panel.closePanel();
        const live = globalThis.fetch;
        const fail = () => {
            vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
        };
        fail();
        panel.reopenPanel();
        await alertSaying('The rules could not be loaded.');
        return { ...panel, live, fail };
    };

    it.each(['Save rule', 'Remove rule'])(
        'says beside "%s" that the rules have not loaded, and reads them again from there',
        async (press) => {
            const { user, live } = await openUnread();
            const pressed = screen.getByRole('button', { name: press });
            await user.click(pressed);
            await alertSaying('Nothing was saved. The rules have not loaded.');
            expect(pressed).toHaveFocus();
            const form = pressed.closest('form');
            if (!form) throw new Error('expected the button in its form');
            // The next step, and in the form that asked rather than under the panel's title alone.
            vi.stubGlobal('fetch', live);
            const land = heldReads();
            await user.click(within(form).getByRole('button', { name: 'Try again' }));
            await regionSaying('status', 'Reading the rules.');
            // On the button that was pressed, so the next press is the change that was asked for.
            expect(pressed).toHaveFocus();
            expect(screen.queryByText(/Nothing was saved/)).toBeNull();
            land();
            await regionSaying(
                'status',
                'The rules have loaded. Nothing was saved yet, so try again.'
            );
            expect(screen.queryByText('Reading the rules.')).toBeNull();
            expect(pressed).toHaveFocus();
            await user.keyboard('{Enter}');
            await regionSaying('status', press === 'Save rule' ? /Rule saved/ : /Rule removed/);
            expect(screen.queryByText(/Nothing was saved/)).toBeNull();
        }
    );

    it('says once, in the form, that a second read failed too', async () => {
        const { user } = await openUnread();
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const first = await alertSaying('Nothing was saved. The rules have not loaded.');
        const form = first.closest('form');
        if (!form) throw new Error('expected the message in the form');
        await user.click(within(form).getByRole('button', { name: 'Try again' }));
        await waitFor(() => expect(screen.getAllByRole('alert')).not.toContain(first));
        await alertSaying('Nothing was saved. The rules have not loaded.');
        // The panel shows its own failure as well, and leaves the saying to the form.
        expect(
            screen.getByText(/The rules could not be loaded/).closest('[role="alert"]')
        ).toBeNull();
    });

    it('leaves the failure under the title as it was said when the form lets go of its own', async () => {
        const { user } = await openUnread();
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const first = await alertSaying('Nothing was saved. The rules have not loaded.');
        const form = first.closest('form');
        if (!form) throw new Error('expected the message in the form');
        const said = () =>
            screen.getByText(/The rules could not be loaded/).closest('[role="alert"]');
        // Said as the panel opened, so it is an alert, and stays one as the form speaks and stops.
        expect(said()).not.toBeNull();
        await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
        expect(said()).not.toBeNull();
        // One that came while the form spoke is not one, and does not turn into one.
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await user.click(await within(form).findByRole('button', { name: 'Try again' }));
        await alertSaying('Nothing was saved. The rules have not loaded.');
        expect(said()).toBeNull();
        await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
        expect(screen.queryByText(/Nothing was saved/)).toBeNull();
        expect(said()).toBeNull();
    });

    it('says nothing of a save refused after its rule was given up', async () => {
        const { user } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        let refuse = () => {};
        vi.stubGlobal(
            'fetch',
            () =>
                new Promise<Response>((resolve) => {
                    refuse = () => {
                        resolve(new Response('unavailable', { status: 503 }));
                    };
                })
        );
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await user.click(screen.getByRole('button', { name: 'Cancel' }));
        await act(async () => {
            refuse();
            await new Promise((resolve) => setTimeout(resolve, 20));
        });
        expect(screen.queryByText(/could not be saved/)).toBeNull();
    });

    it('says a save that came during a read was not made, once the read lands', async () => {
        const { user, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        closePanel();
        const land = heldReads();
        reopenPanel();
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await alertSaying('The rules are being read again. Try again in a moment.');
        land();
        await regionSaying('status', 'The rules have loaded. Nothing was saved yet, so try again.');
        expect(screen.queryByText(/being read again/)).toBeNull();
        // Until the visitor goes on with the rule.
        await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
        expect(screen.queryByText(/Nothing was saved/)).toBeNull();
    });

    it('adds back a removed rule whose product the page never showed', async () => {
        const { user, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: 'Show every rule' }));
        await user.click(screen.getByRole('button', { name: /all-boots/ }));
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-7');
        closePanel();
        await store.replace([nth(shipped, 0, 'a shipped rule')]);
        reopenPanel();
        await waitFor(() =>
            expect(screen.queryByRole('button', { name: 'Remove rule' })).toBeNull()
        );
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved/);
        expect(await store.current()).toMatchObject([
            { id: 'featured-jackets' },
            { id: 'all-boots', hide: ['SL-7'] },
        ]);
    });

    it('opens a kept rule over the rules as they are now, where another tab changed them', async () => {
        const { user, onDraft, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
        expect(screen.getByRole('button', { name: 'Remove rule' })).toBeInTheDocument();
        closePanel();
        // Another tab removed the saved rule the kept one edits, and changed the other.
        await store.replace([{ ...nth(shipped, 1, 'a second shipped rule'), hide: ['SL-3'] }]);
        reopenPanel();
        await waitFor(() =>
            expect(screen.queryByRole('button', { name: 'Remove rule' })).toBeNull()
        );
        expect(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('Featured jackets!');
        // The panel hands the draft on in an effect, after the button has gone.
        await waitFor(() =>
            expect(lastDraft(onDraft)).toMatchObject([
                { id: 'all-boots', hide: ['SL-3'] },
                { id: 'featured-jackets', pin: ['SL-1'] },
            ])
        );
    });

    it('says the same failure again when a second save fails the same way', async () => {
        const { user } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const first = await alertSaying('The rules could not be saved.');
        // A region that keeps the same words says nothing, so the second is said in one anew.
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await waitFor(() => expect(screen.getByRole('alert')).not.toBe(first));
        await alertSaying('The rules could not be saved.');
    });

    it('says nothing on the next open of a save that failed after the panel closed', async () => {
        const { user, closePanel, reopenPanel } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        const host = globalThis.fetch;
        let fail: (error: Error) => void = (_error) => undefined;
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            init?.method === 'POST'
                ? new Promise<Response>((_resolve, reject) => {
                      fail = reject;
                  })
                : host(input, init)
        );
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        closePanel();
        await act(async () => {
            fail(new TypeError('offline'));
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        reopenPanel();
        // The rule was not saved, so it is still in the form.
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-2');
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(screen.queryByText(/could not be saved/)).toBeNull();
    });

    it('edits nothing until the rules are read, and says when they cannot be', async () => {
        vi.stubGlobal('fetch', () => Promise.resolve(new Response('down', { status: 503 })));
        open();
        await regionSaying('alert', 'The rules could not be loaded.');
        expect(screen.queryByRole('button', { name: 'Add a rule' })).toBeNull();
    });

    it('says when a save does not reach the host, as something that went wrong', async () => {
        const { user, onStoreChanged } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const failed = await alertSaying(/^Error: ?The rules could not be saved\. Try again\.$/);
        expect(failed.closest('.dk-callout')).toHaveClass('dk-callout-danger');
        expect(onStoreChanged).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Save rule' })).toBeInTheDocument();
    });

    it('keeps the product’s name under the field once the preview has hidden it', async () => {
        const { user, rerender } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.click(screen.getByRole('radio', { name: /^Hide/ }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        rerender(products.filter((product) => product.sku !== 'SL-2'));
        expect(screen.getByRole('combobox', { name: 'Product' })).toHaveAccessibleDescription(
            /Trail Jacket/
        );
    });

    it('holds the set the host accepted without reading it back', async () => {
        const { user } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Trail first');
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        const live = fetch;
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            init?.method === 'POST' ? live(input, init) : Promise.reject(new TypeError('offline'))
        );
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', 'Rule saved.');
        expect(screen.queryByRole('alert')).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Show every rule' }));
        expect(screen.getByRole('list', { name: 'Every rule' })).toHaveTextContent('Trail first');
        expect((await store.current())?.map((rule) => rule.name)).toContain('Trail first');
    });

    it('says when your rules could not be discarded, as something that went wrong', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        const { user, onStoreChanged } = open();
        await user.click(await screen.findByRole('button', { name: 'Discard your rules' }));
        vi.stubGlobal('fetch', () => Promise.resolve(new Response('down', { status: 503 })));
        await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
        // Beside the way to try again, in the kit's words for an error, with the word said first.
        const failed = await screen.findByRole('alert');
        expect(failed).toHaveTextContent(
            /^Error: ?Your rules could not be discarded\. Try again\.$/
        );
        expect(failed).toHaveClass('dk-field-error');
        expect(onStoreChanged).not.toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Discard your rules' })).toBeInTheDocument();
    });

    it('repeats the host’s words when it refuses a discard', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        const { user, onStoreChanged } = open();
        await user.click(await screen.findByRole('button', { name: 'Discard your rules' }));
        vi.stubGlobal('fetch', () =>
            Promise.resolve(
                Response.json(
                    { errors: [{ message: 'the rules are being saved elsewhere' }] },
                    { status: 409 }
                )
            )
        );
        await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'the rules are being saved elsewhere'
        );
        expect(onStoreChanged).not.toHaveBeenCalled();
        // The saved set is still the visitor's, and the discard is offered again.
        expect(screen.getByRole('button', { name: 'Discard your rules' })).toBeEnabled();
        expect(await store.current()).toEqual([nth(shipped, 1, 'a second shipped rule')]);
    });

    it('reads the rules again when the page, not the panel, built the store anew', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        const { storeBuiltAgain } = open();
        expect(
            await screen.findByRole('button', { name: 'Discard your rules' })
        ).toBeInTheDocument();
        // The banner above the page gave the store its own rules back.
        await store.reset();
        storeBuiltAgain(1);
        await waitFor(() =>
            expect(screen.queryByRole('button', { name: 'Discard your rules' })).toBeNull()
        );
        expect(screen.getByRole('list', { name: 'Rules that apply' })).toHaveTextContent(
            'Featured jackets'
        );
    });

    it('reads the rules again when asked to after a failed read', async () => {
        const live = fetch;
        vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
        const { user } = open();
        await regionSaying('alert', 'The rules could not be loaded.');
        let land: (() => void) | undefined;
        vi.stubGlobal(
            'fetch',
            (input: RequestInfo | URL, init?: RequestInit) =>
                new Promise<Response>((resolve) => {
                    land = () => void live(input, init).then(resolve);
                })
        );
        await user.click(screen.getByRole('button', { name: 'Try again' }));
        // The button goes while the rules are read, so focus waits on the panel's title.
        expect(screen.getByRole('heading', { name: 'Rules for \u201cjacket\u201d' })).toHaveFocus();
        // The kit's loading line, in a part marked busy, with the title outside it.
        const reading = screen.getByText('Reading the rules.');
        expect(reading).toHaveClass('dk-loading');
        expect(reading.closest('[aria-busy="true"]')).not.toBeNull();
        expect(
            screen
                .getByRole('heading', { name: 'Rules for \u201cjacket\u201d' })
                .closest('[aria-busy]')
        ).toBeNull();
        land?.();
        expect(await screen.findByRole('button', { name: 'Add a rule' })).toBeInTheDocument();
        expect(screen.queryByText('Reading the rules.')).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('abandons a read in flight when the panel closes', async () => {
        const signals: AbortSignal[] = [];
        vi.stubGlobal('fetch', (_input: RequestInfo | URL, init?: RequestInit) => {
            if (init?.signal) signals.push(init.signal);
            return new Promise<Response>(() => undefined);
        });
        const { closePanel } = open();
        await waitFor(() => expect(signals).toHaveLength(1));
        closePanel();
        expect(signals[0]?.aborted).toBe(true);
    });

    it('treats a 200 that is not the rules as a failed read', async () => {
        vi.stubGlobal('fetch', () => Promise.resolve(Response.json({ error: 'nope' })));
        open();
        await regionSaying('alert', 'The rules could not be loaded.');
        expect(screen.queryByRole('button', { name: 'Add a rule' })).toBeNull();
    });

    it('keeps the last set under an open form while the next is read', async () => {
        const { user, storeBuiltAgain, onDraft } = open();
        await user.click(await screen.findByRole('button', { name: /Featured jackets/ }));
        vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
        storeBuiltAgain(1);
        // The rule is still one the store has, and the draft still carries the whole set.
        expect(screen.getByRole('button', { name: 'Remove rule' })).toBeInTheDocument();
        await user.type(screen.getByRole('textbox', { name: 'Name' }), '!');
        const draft = lastDraft(onDraft);
        expect(draft.map((rule) => rule.id)).toEqual(['all-boots', 'featured-jackets']);
    });

    it('refuses a save while the rules for a change made elsewhere are still being read', async () => {
        const { user, storeBuiltAgain, onStoreChanged } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        // The page's banner reset the store, and the read it starts never lands.
        vi.stubGlobal('fetch', () => new Promise<Response>(() => undefined));
        storeBuiltAgain(1);
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        const refused = await alertSaying('The rules are being read again. Try again in a moment.');
        expect(refused.closest('.dk-callout')).toHaveClass('dk-callout-danger');
        expect(onStoreChanged).not.toHaveBeenCalled();
        expect(await store.current()).toBeUndefined();
    });

    it('edits again once a read that failed is made good by the next opening', async () => {
        const live = fetch;
        vi.stubGlobal('fetch', () => Promise.reject(new TypeError('offline')));
        const { user, closePanel, reopenPanel } = open();
        await regionSaying('alert', 'The rules could not be loaded.');
        vi.stubGlobal('fetch', live);
        closePanel();
        reopenPanel();
        expect(await screen.findByRole('button', { name: 'Add a rule' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).toBeNull();
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        expect(screen.getByRole('textbox', { name: 'Name' })).toBeInTheDocument();
    });

    it('drops a read of the rules that lands after a newer one', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        // Each read waits until the test answers it and ignores its abort signal, so the older one
        // still lands.
        const answers: ((response: Response) => void)[] = [];
        vi.stubGlobal(
            'fetch',
            () =>
                new Promise<Response>((resolve) => {
                    answers.push(resolve);
                })
        );
        const { storeBuiltAgain } = open();
        await waitFor(() => expect(answers).toHaveLength(1));
        storeBuiltAgain(1);
        await waitFor(() => expect(answers).toHaveLength(2));
        nth(answers, 1, 'the newer read')(Response.json({ rules: shipped, edited: true }));
        expect(
            await screen.findByRole('button', { name: 'Discard your rules' })
        ).toBeInTheDocument();
        const older = Response.json({ rules: [], edited: false });
        const read = vi.spyOn(older, 'json');
        nth(answers, 0, 'the older read')(older);
        await waitFor(() => expect(read).toHaveBeenCalled());
        // The body is read in microtasks, so a timer runs once the answer has been handled.
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
        expect(screen.getByRole('button', { name: 'Discard your rules' })).toBeInTheDocument();
        expect(screen.getByRole('list', { name: 'Rules that apply' })).toHaveTextContent(
            'Featured jackets'
        );
        expect(screen.queryByText('Reading the rules.')).toBeNull();
    });

    it('says nothing on the next opening about a save that landed after the panel closed', async () => {
        const { user, onStoreChanged, closePanel, reopenPanel } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        const live = fetch;
        let land: (() => void) | undefined;
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            init?.method === 'POST'
                ? new Promise<Response>((resolve) => {
                      land = () => void live(input, init).then(resolve);
                  })
                : live(input, init)
        );
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await waitFor(() => expect(land).toBeDefined());
        closePanel();
        land?.();
        await waitFor(() => expect(onStoreChanged).toHaveBeenCalledTimes(1));
        reopenPanel();
        await screen.findByRole('list', { name: 'Rules that apply' });
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('says nothing on the next opening about a discard refused after the panel closed', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        const { user, closePanel, reopenPanel } = open();
        await user.click(await screen.findByRole('button', { name: 'Discard your rules' }));
        let refuse: (() => void) | undefined;
        const live = fetch;
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            init?.method === 'DELETE'
                ? new Promise<Response>((resolve) => {
                      refuse = () =>
                          resolve(
                              Response.json(
                                  { errors: [{ message: 'the rules are being saved elsewhere' }] },
                                  { status: 409 }
                              )
                          );
                  })
                : live(input, init)
        );
        await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
        await waitFor(() => expect(refuse).toBeDefined());
        closePanel();
        refuse?.();
        reopenPanel();
        expect(await screen.findByRole('button', { name: 'Discard your rules' })).toBeVisible();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('tells the page of a discard the host accepted after the panel closed', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        const { user, onStoreChanged, closePanel } = open();
        await user.click(await screen.findByRole('button', { name: 'Discard your rules' }));
        let accept: (() => void) | undefined;
        const live = fetch;
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            init?.method === 'DELETE'
                ? new Promise<Response>((resolve) => {
                      accept = () => void live(input, init).then(resolve);
                  })
                : live(input, init)
        );
        await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
        await waitFor(() => expect(accept).toBeDefined());
        closePanel();
        accept?.();
        await waitFor(() => expect(onStoreChanged).toHaveBeenCalledTimes(1));
    });

    it('says nothing on the next opening of what was said before', async () => {
        const { user, closePanel, reopenPanel } = open();
        await screen.findByRole('list', { name: 'Rules that apply' });
        await user.click(screen.getByRole('button', { name: 'Add a rule' }));
        await user.type(screen.getByRole('combobox', { name: 'Product' }), 'SL-2');
        await user.click(screen.getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', 'Rule saved.');
        closePanel();
        reopenPanel();
        await screen.findByRole('list', { name: 'Rules that apply' });
        expect(screen.queryByRole('status')).toBeNull();
    });

    it('gives the store’s own rules back only after a second press', async () => {
        await store.replace([nth(shipped, 1, 'a second shipped rule')]);
        const { user, onStoreChanged } = open();
        await user.click(await screen.findByRole('button', { name: 'Discard your rules' }));
        expect(screen.getByText(/Discard your rules\?/)).toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Keep them' }));
        expect(await store.current()).toHaveLength(1);
        expect(onStoreChanged).not.toHaveBeenCalled();

        await user.click(screen.getByRole('button', { name: 'Discard your rules' }));
        await user.click(screen.getByRole('button', { name: 'Yes, discard' }));
        await waitFor(() => expect(onStoreChanged).toHaveBeenCalledTimes(1));
        expect(await store.current()).toBeUndefined();
        await regionSaying('status', 'The store’s own rules are back.');
        expect(screen.getByRole('list', { name: 'Rules that apply' })).toHaveTextContent(
            'Featured jackets'
        );
        expect(screen.queryByRole('button', { name: 'Discard your rules' })).toBeNull();
    });
});
