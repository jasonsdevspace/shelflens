import type { SayOptions } from '@jasonsdevspace/design-kit/controls';
import { useStatus } from '@jasonsdevspace/design-kit/react';
import { useEffect, useRef } from 'react';

/**
 * Says a line on the page's status line each time it changes to words, through the design kit's
 * `useStatus`, with the kit's options: given a time to settle, words that change again before that
 * time are said only as they end up, and polite words give way to firm ones said with them. The
 * words are read again as the kit puts them in, so a line emptied in the meantime, as the results'
 * line is while the next answer loads, or one whose part has gone, says nothing late.
 */
export const useSaid = (text: string, { settle = 0, polite = false }: SayOptions = {}): void => {
    const say = useStatus();
    const latest = useRef(text);
    useEffect(() => {
        latest.current = text;
        if (text === '') return;
        say(() => latest.current || null, { settle, polite });
    }, [say, text, settle, polite]);
    useEffect(
        () => () => {
            latest.current = '';
        },
        []
    );
};
