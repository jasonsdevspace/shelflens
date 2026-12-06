import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { heard } from '../test/heard.js';
import { useSaid } from './useSaid.js';

/*
 * The status line says a change once it has settled, so text that changes again and again in
 * quick succession is heard once, as it ends up, and an answer that comes back the same is heard
 * again. The kit puts each message on the line a tenth of a second after it is said, which is the
 * moment after each change these wait for, and nothing else is said in between.
 */

const PUT_IN = 100;

const wait = (ms: number) =>
    act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });

const Said = ({
    text,
    settle,
}: {
    readonly text: string;
    readonly settle?: number | undefined;
}) => {
    useSaid(text, { settle });
    return null;
};

const line = (text: string, settle?: number) => (
    <StatusProvider>
        <Said text={text} settle={settle} />
    </StatusProvider>
);

describe('a status line', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('says each change a moment after it, when it has no time to settle', async () => {
        const { rerender } = render(line('7 results'));
        expect(heard()).toEqual([]);
        await wait(PUT_IN);
        expect(heard()).toEqual(['7 results']);
        rerender(line('26 results'));
        await wait(PUT_IN);
        expect(heard()).toEqual(['7 results', '26 results']);
    });

    it('says only where quick changes end up, once they have stayed that long', async () => {
        const { rerender } = render(line('', 750));
        for (const text of ['7 results', '', '26 results', '', '79 results']) {
            rerender(line(text, 750));
            await wait(300);
            expect(heard()).toEqual([]);
        }
        await wait(450 + PUT_IN);
        expect(heard()).toEqual(['79 results']);
    });

    it('says nothing late when the words are taken away before they settle', async () => {
        // The results' line is emptied while the next answer loads, so words still settling as it
        // empties belong to an answer the page no longer shows.
        const { rerender } = render(line('7 results', 750));
        await wait(300);
        rerender(line('', 750));
        await wait(750 + PUT_IN);
        expect(heard()).toEqual([]);
    });

    it('says nothing late when the part that said it goes before the words are put in', async () => {
        // The results go as a product opens, and the reading line as the review is drawn, so words
        // they said a moment before belong to a view no longer on the page.
        const { rerender } = render(line('7 results'));
        rerender(<StatusProvider>{null}</StatusProvider>);
        await wait(PUT_IN * 3);
        expect(heard()).toEqual([]);
    });

    it('says nothing late when the part goes while its words settle', async () => {
        const { rerender } = render(line('7 results', 750));
        await wait(300);
        rerender(<StatusProvider>{null}</StatusProvider>);
        await wait(750 + PUT_IN);
        expect(heard()).toEqual([]);
    });

    it('says an answer again when a change brings back the same one', async () => {
        // A sort, or a filter that leaves the count as it was, empties the line while the answer
        // loads and brings back the same words, which have to be heard again as a change.
        const { rerender } = render(line('26 results', 750));
        await wait(750 + PUT_IN);
        expect(heard()).toEqual(['26 results']);
        rerender(line('', 750));
        await wait(200);
        rerender(line('26 results', 750));
        await wait(750);
        expect(heard()).toEqual(['26 results']);
        await wait(PUT_IN);
        expect(heard()).toEqual(['26 results', '26 results']);
    });
});
