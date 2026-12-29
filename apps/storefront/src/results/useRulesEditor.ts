import type { Rule } from '@jasonsdevspace/shelflens';
import { VERSION_HEADER } from '@shelflens/api';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { createLatest } from '../client/latest.js';
import { readRules, type RulesBody, saveRules } from '../client/rules.js';
import { type Form, type Named, type Problems, problemsOf, ruleOf } from './rule-form.js';
import { type Discard, useDiscard } from './useDiscard.js';

export interface RulesEditorOptions {
    /** Where the rules are read and saved. */
    readonly rulesUrl: string;
    /**
     * The store was built again, under a new version. Answers with the revision
     * that build made.
     */
    readonly onStoreChanged: () => number;
    /**
     * Counts the times the store was built again, by this panel or by the page,
     * so a change made elsewhere is read.
     */
    readonly storeRevision: number;
    /**
     * Whether the panel is open. Closed, nothing is read or previewed, and a rule being typed is
     * kept for the next opening.
     */
    readonly enabled: boolean;
    /** The search the page is for. A rule kept while the panel is closed goes with it. */
    readonly phrase: string | undefined;
}

/** What the panel holds and does. */
export interface RulesEditor {
    readonly rules: readonly Rule[];
    readonly edited: boolean;
    readonly editable: boolean;
    /** Whether the rules could not be read for the store as it is now. */
    readonly failed: boolean;
    readonly form: Form | undefined;
    readonly tried: boolean;
    readonly problems: Problems;
    /** What the panel says of the last change it was asked for, or nothing. */
    readonly message: Line | undefined;
    /**
     * Giving up the saved set: the step the visitor is on and what the host said if it refused,
     * let go when a rule is taken up, when the store changes and when the panel closes.
     */
    readonly discarding: Discard;
    readonly fields: RefObject<HTMLFormElement | null>;
    /**
     * The whole set with the rule being typed in it, once that rule is sound, for the preview. The
     * rule has its saved name, or none where it has never had one, until it is saved. A closed panel
     * has none, whatever rule it keeps.
     */
    readonly draft: readonly Rule[] | undefined;
    /** Reads the rules again after a read failed. */
    readonly retry: () => void;
    /** Reads them again for a change they stopped, and says so where the change was asked for. */
    readonly retryForChange: () => void;
    readonly edit: (next: Form, products: readonly Named[]) => void;
    /** Takes in the products the page shows while a rule is open, which the rule may then name. */
    readonly see: (products: readonly Named[]) => void;
    readonly close: () => void;
    readonly save: () => void;
    readonly remove: () => void;
}

/** What came of a change: news, or something that went wrong. */
interface Said {
    /** The words, or nothing where rules not read stopped the change, which `lineOf` words. */
    readonly text: string | undefined;
    readonly failed: boolean;
    /** Which line this is, new each time, so the same words said again are a new line. */
    readonly at: number;
}

/** A line as the panel says it. */
interface Line extends Said {
    readonly text: string;
    /** Whether the way on is to read the rules again. */
    readonly again: boolean;
}

const NOT_SAVED = 'The rules could not be saved. Try again.';
const NOT_READ = 'Nothing was saved. The rules have not loaded.';
const NOT_YET = 'The rules are being read again. Try again in a moment.';
const READING = 'Reading the rules.';
const NOW_READ = 'The rules have loaded. Nothing was saved yet, so try again.';

/**
 * The words of what came of a change. Where rules not read stopped it, they come from how the read
 * stands now, so the line never outlives its cause.
 */
const lineOf = (said: Said | undefined, editable: boolean, unread: boolean): Line | undefined => {
    if (!said) return undefined;
    if (said.text !== undefined) return { ...said, text: said.text, again: false };
    if (editable) return { ...said, text: NOW_READ, failed: false, again: false };
    if (unread) return { ...said, text: NOT_READ, failed: true, again: true };
    return { ...said, text: said.failed ? NOT_YET : READING, again: false };
};

interface Loaded extends RulesBody {
    /**
     * The store revision this set is the rules of, or nothing from an opening until its read lands,
     * since another tab may have saved meanwhile. Another revision means another set.
     */
    readonly revision: number | undefined;
}

/**
 * The rules the host holds, read once the panel opens and again whenever
 * the store was built anew by something other than this panel's own save:
 * its own reset, or the page's. Until the set for the current revision is
 * read nothing can be edited, since a save posts the whole set and a set
 * built on an older one would post that one back. A set the host has just
 * accepted is the set for the revision that save made, so the read for
 * that one revision is skipped.
 */
const useLoadedRules = (rulesUrl: string, storeRevision: number, enabled: boolean) => {
    const [loaded, setLoaded] = useState<Loaded>();
    const [failedFor, setFailedFor] = useState<number>();
    // The revision this panel's own save made, whose read is skipped, once.
    const own = useRef<number>(undefined);
    // Only the newest read's answer is kept, so an older one landing later never overwrites it.
    const [latest] = useState(createLatest);
    // Counts the times asked again after a failed read.
    const [attempt, setAttempt] = useState(0);
    /** The host accepted this set under this revision, so it is the set. */
    const accept = (rules: readonly Rule[], revision: number) => {
        own.current = revision;
        setLoaded({ rules, edited: true, revision });
    };
    useEffect(() => {
        // First, so a save that lands once the panel is closed does not skip the next opening's read.
        if (storeRevision === own.current) {
            own.current = undefined;
            return;
        }
        if (!enabled) return;
        void latest
            .run((signal) => readRules(rulesUrl, signal))
            .then((outcome) => {
                if (outcome.stale) return;
                const next = outcome.value;
                if (next) {
                    setLoaded({ ...next, revision: storeRevision });
                    // A read that failed at this revision is made good by this one.
                    setFailedFor(undefined);
                } else {
                    setFailedFor(storeRevision);
                }
            });
        return () => {
            latest.cancel();
        };
    }, [rulesUrl, storeRevision, enabled, attempt, latest]);
    /** The panel opened, so the set is for the form alone until the read that starts lands. */
    const reopen = () => {
        setLoaded((before) => before && { ...before, revision: undefined });
    };
    /** Reads the set again, with the failure put away while it is on its way. */
    const retry = () => {
        setFailedFor(undefined);
        setAttempt((n) => n + 1);
    };
    // The last set read is kept for the form while the next is on its way, but only
    // the set for the store as it is now can be saved over.
    return {
        rules: loaded?.rules ?? [],
        edited: loaded?.edited ?? false,
        editable: loaded?.revision === storeRevision && failedFor !== storeRevision,
        /** Whether the set was read since the panel opened, which a preview waits for. */
        read: loaded?.revision !== undefined,
        failed: failedFor === storeRevision,
        accept,
        reopen,
        retry,
    };
};

/** What came of the last change, put into words by how the read of the rules stands. */
const useSaid = (editable: boolean, unread: boolean) => {
    const [said, setSaid] = useState<Said>();
    const lines = useRef(0);
    return {
        line: lineOf(said, editable, unread),
        put: (text: string | undefined, failed: boolean) => {
            lines.current += 1;
            setSaid({ text, failed, at: lines.current });
        },
        clear: () => {
            setSaid(undefined);
        },
    };
};

const versionLine = (response: Response, said: string): string => {
    const version = response.headers.get(VERSION_HEADER);
    return version
        ? `${said}. The store is now version ${version.split('+').pop() ?? ''}.`
        : `${said}.`;
};

/** Every product a rule names, which the host has already checked exist. */
const namedBy = (rules: readonly Rule[]): readonly string[] =>
    rules.flatMap((rule) => [
        ...(rule.pin ?? []),
        ...(rule.hide ?? []),
        ...(rule.boost ?? []).flatMap((a) => a.ids ?? []),
        ...(rule.bury ?? []).flatMap((a) => a.ids ?? []),
    ]);

/**
 * The editor behind the panel. It lives in the page rather than in the
 * panel, so the panel can be a drawer on a phone and a column beside the
 * results on a wider screen, and crossing from one to the other draws the
 * panel anew without losing the rule being typed, its problems, its preview,
 * the message after a save, or the step of a discard and the host's refusal.
 */
export const useRulesEditor = ({
    rulesUrl,
    onStoreChanged,
    storeRevision,
    enabled,
    phrase,
}: RulesEditorOptions): RulesEditor => {
    const { rules, edited, editable, read, failed, accept, reopen, retry } = useLoadedRules(
        rulesUrl,
        storeRevision,
        enabled
    );
    const [form, setForm] = useState<Form>();
    const [tried, setTried] = useState(false);
    const said = useSaid(editable, failed);
    const fields = useRef<HTMLFormElement>(null);
    // Counts the times the visitor moved on from a discard: took up a rule or closed the panel.
    const [movedOn, setMovedOn] = useState(0);
    const close = () => {
        setForm(undefined);
        setTried(false);
    };
    // A closed panel keeps the rule being typed, since one press of Rules closes it, and lets go of
    // what it said and of a discard. The rule goes with its search and its store, unless the panel is
    // open both before and after either changes.
    const page = JSON.stringify([phrase, storeRevision]);
    const [was, setWas] = useState({ enabled, page });
    if (was.enabled !== enabled || was.page !== page) {
        setWas({ enabled, page });
        if (was.page !== page && !(was.enabled && enabled)) close();
        if (enabled && !was.enabled) reopen();
        if (!enabled) {
            said.clear();
            setMovedOn((n) => n + 1);
        }
    }
    // Whether the panel is open now, for a request that lands after it closed.
    const isOpen = useRef(enabled);
    useEffect(() => {
        isOpen.current = enabled;
    }, [enabled]);
    // Said only while the panel is open: an answer that lands after it closed is not news on the
    // next open.
    const say = (text: string | undefined, failed: boolean) => {
        if (isOpen.current) said.put(text, failed);
    };

    // A product the rule may name: one the page showed while the rule was open, since
    // a hide or a bury takes it off the preview the moment it is named, or one a saved
    // rule names or named as it was opened, which the host has checked.
    const knownFor = (next: Form) =>
        new Set([...next.seen.map((product) => product.sku), ...next.named, ...namedBy(rules)]);
    const problems = form ? problemsOf(form, knownFor(form)) : {};
    const valid = form !== undefined && Object.keys(problems).length === 0;

    /** The whole set with the form's rule in it, which is what the preview and the save are made of. */
    const setWith = (rule: Rule): readonly Rule[] => [
        ...rules.filter((kept) => kept.id !== rule.id),
        rule,
    ];

    // The preview keeps the name the host has, since a name changes no result, and a letter typed
    // into it would ask for the same results and have them said again. A rule with none goes by its
    // id, which holds still as its search words are typed. It is made anew from the rules last read,
    // and waits for the read an opening starts, since another tab may have changed them.
    const previewed = (next: Form) => {
        const { name: _typed, ...rule } = ruleOf(next);
        const name = rules.find((saved) => saved.id === rule.id)?.name;
        return setWith(name === undefined ? rule : { ...rule, name });
    };
    const draft = enabled && valid && read ? previewed(form) : undefined;

    /** Holds a rule as it now is, with the products shown added to those it has seen. */
    const hold = (next: Form, products: readonly Named[]) => {
        const shown = new Set(next.seen.map((product) => product.sku));
        const seen = [...next.seen, ...products.filter((product) => !shown.has(product.sku))];
        setForm({ ...next, seen });
    };
    const edit = (next: Form, products: readonly Named[]) => {
        hold(next, products);
        said.clear();
        if (!form) setMovedOn((n) => n + 1);
    };
    const see = (products: readonly Named[]) => {
        const seen = new Set(form?.seen.map((product) => product.sku));
        if (form && products.some((product) => !seen.has(product.sku))) hold(form, products);
    };

    /** The store is new: the page forgets first, so nothing it shows next is from before. */
    const changed = (news: string): number => {
        const revision = onStoreChanged();
        say(news, false);
        close();
        return revision;
    };

    const commit = async (set: readonly Rule[], news: string) => {
        // A set built on rules the panel could not read is not one to post.
        if (!editable) {
            say(undefined, true);
            return;
        }
        const saved = await saveRules(rulesUrl, set);
        if (!saved.ok) {
            say(saved.reason ?? NOT_SAVED, true);
            return;
        }
        // The host has the set, so the panel does too, without reading it back.
        accept(set, changed(versionLine(saved.response, news)));
    };

    // A save the form's problems stop puts focus on the first field with a problem, once the
    // problems are on the page, which is a render after the attempt.
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (attempt > 0)
            fields.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    }, [attempt]);

    const save = () => {
        if (!form) return;
        setTried(true);
        if (!valid) {
            setAttempt((n) => n + 1);
            return;
        }
        void commit(setWith(ruleOf(form)), 'Rule saved');
    };

    const remove = () => {
        if (form) {
            void commit(
                rules.filter((kept) => kept.id !== form.id),
                'Rule removed'
            );
        }
    };

    // Let go when a rule is taken up, the panel closes or the store changes.
    const discarding = useDiscard(
        rulesUrl,
        // The host has its own rules back. Which those are is the host's to say, so the read follows.
        () => {
            changed('The store\u2019s own rules are back.');
        },
        `${String(storeRevision)}:${String(movedOn)}`
    );

    return {
        rules,
        edited,
        editable,
        failed,
        form,
        tried,
        problems,
        message: said.line,
        discarding,
        fields,
        draft,
        retry: () => {
            // What stopped a change is on its way to being put right.
            said.clear();
            retry();
        },
        retryForChange: () => {
            say(undefined, false);
            retry();
        },
        edit,
        see,
        close: () => {
            // What a change of the rule came to goes with the rule.
            said.clear();
            close();
        },
        save,
        remove,
    };
};
