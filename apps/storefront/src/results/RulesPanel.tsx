import { Button, useFocusAfterDraw, useKeptFocus } from '@jasonsdevspace/design-kit/react';
import type { Rule } from '@jasonsdevspace/shelflens';
import { useEffect, useRef, useState } from 'react';

import { Ask } from '../app/Ask.jsx';
import { LoadFailure } from '../app/LoadFailure.jsx';
import { SetApart } from '../app/SetApart.jsx';
import { useStoreInfo } from '../app/StoreContext.jsx';
import { type Form, formOf, fresh, type Named, summary } from './rule-form.js';
import { RuleForm } from './RuleForm.jsx';
import type { Discard } from './useDiscard.js';
import type { RulesEditor } from './useRulesEditor.js';

export interface RulesPanelProps {
    /** The editor the page holds. */
    readonly editor: RulesEditor;
    /**
     * The search the rules are read for. Rules apply to a search, so without
     * one the panel says so.
     */
    readonly phrase: string | undefined;
    /**
     * The ids of the rules the engine applied to this search, or set aside for
     * its sort, or nothing until the store has answered once.
     */
    readonly applied: readonly string[] | undefined;
    /** The products on the results page, which a rule can name. */
    readonly products: readonly Named[];
    /** The brands on the results page, which a boost or a bury can name. */
    readonly brands: readonly string[];
    /** The ids of the rules the sort set aside, each marked so in the list. */
    readonly setAside: readonly string[];
}

// For a developer: the read either never reached the host or came back as something else. Only
// development shows it, so the build leaves the words out.
const READ_FAILED = import.meta.env.DEV ? 'the rules path did not answer with a set of rules' : '';

const RuleList = ({
    rules,
    applied,
    setAside,
    phrase,
    onPick,
}: {
    readonly rules: readonly Rule[];
    readonly applied: readonly string[] | undefined;
    readonly setAside: readonly string[];
    readonly phrase: string | undefined;
    readonly onPick: (rule: Rule) => void;
}) => {
    const { locale } = useStoreInfo();
    const [showAll, setShowAll] = useState(false);
    if (applied === undefined) return null;
    const applying = rules.filter((rule) => applied.includes(rule.id));
    const listed = showAll ? rules : applying;
    return (
        <>
            {!phrase && applying.length === 0 && !showAll && (
                <p className="dk-muted">
                    A rule applies to a search. Search for something to see the rules that apply to
                    it.
                </p>
            )}
            {phrase && applying.length === 0 && !showAll && (
                <p className="dk-muted">No rule applies to &ldquo;{phrase}&rdquo;.</p>
            )}
            {listed.length > 0 && (
                // Written out, since Safari drops a list's role where its markers are taken off.
                <ul
                    className="dk-rows dk-rows-options"
                    aria-label={showAll ? 'Every rule' : 'Rules that apply'}
                    role="list"
                >
                    {listed.map((rule) => (
                        <li key={rule.id}>
                            <button type="button" className="dk-row" onClick={() => onPick(rule)}>
                                <span className="dk-row-text">
                                    <span className="dk-row-title">{rule.name ?? rule.id}</span>
                                    <span className="dk-visually-hidden">,</span>{' '}
                                    <span className="dk-row-detail">{summary(rule, locale)}</span>
                                    {setAside.includes(rule.id) && (
                                        <>
                                            <span className="dk-visually-hidden">,</span>{' '}
                                            <span className="dk-row-detail">
                                                Set aside by this sort
                                            </span>
                                        </>
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {rules.length > applying.length && (
                <Button text small onClick={() => setShowAll(!showAll)}>
                    {showAll ? 'Show the rules that apply' : 'Show every rule'}
                </Button>
            )}
        </>
    );
};

/** Two steps to give up a saved set, since there is no undo for it, drawn from where it is held. */
export const DiscardRules = ({
    held,
    small = false,
}: {
    readonly held: Discard;
    /** Drawn under a list, at the list's size, as in the rules panel. */
    readonly small?: boolean;
}) => {
    if (!held.asking) {
        return (
            <>
                {/* In the kit's words for an error, beside the way to try again rather than in a
                callout of its own, since it can sit in the banner's callout. */}
                {held.failure !== undefined && (
                    <span className="dk-field-error" role="alert">
                        <span className="dk-visually-hidden">Error:</span> {held.failure}{' '}
                    </span>
                )}
                <Button text small={small} onClick={() => held.ask(true)}>
                    Discard your rules
                </Button>
            </>
        );
    }
    return (
        <Ask
            question="Discard your rules? They cannot be brought back."
            yes="Yes, discard"
            no="Keep them"
            onYes={() => void held.discard()}
            onNo={() => held.ask(false)}
            small={small}
        />
    );
};

/**
 * The merchandiser's side of the store: the rules that apply to the current
 * search, one of them open for editing, and a draft the results beside this
 * panel preview before it is saved.
 *
 * The page holds the editor, through `useRulesEditor`. The draft, the whole set
 * with the edited rule in it, is what the page asks the API to preview in
 * place of the store's rules. Saving posts the same set to the rules path,
 * and the host builds the store again under a new version before it answers,
 * so the next search is the one the preview showed. The store's own rules are
 * two presses away, in the panel and on every results page while a saved set
 * is in effect, so the tour never describes a store nobody can get back to.
 */
export const RulesPanel = ({
    editor,
    phrase,
    applied,
    products,
    brands,
    setAside,
}: RulesPanelProps) => {
    const { rules, edited, editable, failed, form, tried, problems, message, fields } = editor;
    const edit = (next: Form) => editor.edit(next, products);
    // A filter changes what the page shows with the rule left as it is, so each answer is taken in as
    // it is drawn, and not only as a field changes.
    useEffect(() => {
        editor.see(products);
    });
    const title = useRef<HTMLHeadingElement>(null);
    // The list and the form take one another's place, and the button pressed goes with the one
    // that leaves. Opening a rule goes on to its form, and closing it stays in the panel.
    const focusAfterDraw = useFocusAfterDraw();
    const open = (next: Form) => {
        edit(next);
        focusAfterDraw(() => fields.current?.querySelector('input') ?? null);
    };
    const kept = useKeptFocus<HTMLDivElement>(() => title.current);
    return (
        <div className="rules" ref={kept}>
            {/* Takes focus from Try again, which goes while the rules are read. */}
            <h2 className="rules-title" tabIndex={-1} ref={title}>
                {phrase ? `Rules for \u201c${phrase}\u201d` : 'Rules'}
            </h2>
            {/* News of a change, which closed the form. The form says what went wrong, and a rule
                given up before the answer came has nothing to try again. */}
            {!form && message && !message.failed && (
                <SetApart live="status">{message.text}</SetApart>
            )}
            {failed && (
                <LoadFailure
                    what="The rules"
                    reason={READ_FAILED}
                    // Said by the form as well, beside the button that was pressed, and heard once.
                    announce={message?.again !== true}
                    onRetry={() => {
                        title.current?.focus();
                        editor.retry();
                    }}
                />
            )}
            {!failed && !editable && !form && (
                // The part that waits is marked busy, apart from the title and the failure.
                <div aria-busy="true">
                    <p className="dk-loading">Reading the rules.</p>
                </div>
            )}
            {form ? (
                <RuleForm
                    form={form}
                    problems={problems}
                    tried={tried}
                    products={products}
                    brands={brands}
                    existing={rules.some((rule) => rule.id === form.id)}
                    fields={fields}
                    message={message}
                    onRetry={(pressed) => {
                        // Reads the rules alone, where the title's button also loads the page again
                        // if a reload was put off, since that would lose the rule being typed.
                        editor.retryForChange();
                        // The button goes with the message, and the next step is the change it
                        // stopped. That is under the message, which has to stay in view if the read
                        // fails.
                        focusAfterDraw(
                            () =>
                                pressed?.isConnected
                                    ? pressed
                                    : (fields.current?.querySelector('[type="submit"]') ?? null),
                            { preventScroll: true }
                        );
                    }}
                    onChange={edit}
                    onSave={editor.save}
                    onCancel={editor.close}
                    onRemove={editor.remove}
                />
            ) : (
                editable && (
                    <>
                        <RuleList
                            rules={rules}
                            applied={applied}
                            setAside={setAside}
                            phrase={phrase}
                            onPick={(rule) => open(formOf(rule))}
                        />
                        <div className="dk-actions">
                            <Button text small onClick={() => open(fresh(phrase))}>
                                Add a rule
                            </Button>
                        </div>
                        {edited && <DiscardRules held={editor.discarding} small />}
                    </>
                )
            )}
        </div>
    );
};
