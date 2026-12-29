import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadReader } from './load-reader.js';
import { reader } from './reader.js';

describe('the part of the page that reads a file', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('is given once it loads', async () => {
        await expect(loadReader(() => Promise.resolve({ reader }))).resolves.toBe(reader);
    });

    it('is nothing where it fails', async () => {
        await expect(
            loadReader(() => Promise.reject(new TypeError('failed to fetch')))
        ).resolves.toBeUndefined();
    });

    it('is nothing where it never comes', async () => {
        const part = loadReader(() => new Promise(() => undefined));
        await vi.advanceTimersByTimeAsync(30_000);
        await expect(part).resolves.toBeUndefined();
    });
});
