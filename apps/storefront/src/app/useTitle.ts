import { useEffect } from 'react';

/**
 * The browser tab names what the page shows, before the name the page has of its own, and has that
 * name back once there is nothing to name.
 */
export const useTitle = (name: string | undefined) => {
    useEffect(() => {
        if (name === undefined) return;
        const before = document.title;
        document.title = before === '' ? name : `${name}, ${before}`;
        return () => {
            document.title = before;
        };
    }, [name]);
};
