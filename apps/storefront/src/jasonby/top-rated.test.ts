// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { topRated } from './top-rated.js';

describe('top rated', () => {
    it.each([
        [{ average: 4.5, count: 100 }, true],
        [{ average: 4.4, count: 100 }, false],
        [{ average: 4.5, count: 99 }, false],
        [null, false],
        [undefined, false],
    ])('%j is %s', (rating, is) => {
        expect(topRated(rating)).toBe(is);
    });
});
