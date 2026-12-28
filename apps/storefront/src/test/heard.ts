import { act, waitFor } from '@testing-library/react';
import { expect, vi } from 'vitest';

/*
 * What a screen reader hears on the design kit's status line. The kit adds each message to the
 * line as an element of its own a tenth of a second after it is said, and takes it out two seconds
 * later, so a test reads what was added, in order, rather than what the line holds at one moment.
 * The setup file listens from the start of every test and forgets between tests.
 */

const said: string[] = [];

/** Whether a node is a message the kit added to a status line. */
const isMessage = (node: Node): node is Element =>
    node instanceof Element && node.parentElement?.getAttribute('role') === 'log';

/** Keeps each message the records added. */
const collect = (records: readonly MutationRecord[]): void => {
    for (const record of records) {
        for (const node of record.addedNodes) {
            if (isMessage(node)) said.push(node.textContent);
        }
    }
};

const observer =
    typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(collect);

/** Starts listening to the document, for the setup file. */
export const listenForStatus = (): void => {
    if (typeof document === 'undefined') return;
    said.length = 0;
    observer?.observe(document.body, { childList: true, subtree: true });
};

/** Stops listening and forgets what was said, for the setup file. */
export const stopListening = (): void => {
    observer?.takeRecords();
    observer?.disconnect();
    said.length = 0;
};

/** Every message said on a status line since the test began, in order. */
export const heard = (): readonly string[] => {
    collect(observer?.takeRecords() ?? []);
    return [...said];
};

/** The last message said, or nothing when none has been. */
const lastHeard = (): string | undefined => heard().at(-1);

/** Waits until the last message said is this one, exactly. */
export const toHear = (message: string, timeout?: number): Promise<void> =>
    waitFor(
        () => {
            expect(lastHeard()).toBe(message);
        },
        timeout === undefined ? undefined : { timeout }
    );

/** Text as a pattern that matches it alone. */
export const literally = (text: string): string => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The results' line for a heading, whole: the heading's words, with the page after them where
 * there is more than one.
 */
export const resultsLine = (heading: string, page = 1): RegExp =>
    new RegExp(`^${literally(heading)}(, page ${page} of \\d+)?$`);

/** Waits until the last message said matches this pattern, which a test writes whole. */
export const toHearMatching = (pattern: RegExp, timeout?: number): Promise<void> =>
    waitFor(
        () => {
            expect(lastHeard()).toMatch(pattern);
        },
        timeout === undefined ? undefined : { timeout }
    );

/** The tenth of a second the kit waits before it puts a message on the line, and a little more. */
const PUT_IN_MS = 150;

/**
 * Waits past the moment design-kit would put a message on the line, then holds that everything said
 * since the test began is these messages, exactly, so nothing more was said. A test that steps a
 * clock has it stepped.
 */
export const toHaveHeardOnly = async (messages: readonly string[]): Promise<void> => {
    if (vi.isFakeTimers()) await act(() => vi.advanceTimersByTimeAsync(PUT_IN_MS));
    else await new Promise((resolve) => setTimeout(resolve, PUT_IN_MS));
    expect(heard()).toEqual(messages);
};
