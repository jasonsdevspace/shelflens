import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** More rounds than any test's timers and frames take to run out. */
const ROUNDS = 1000;

/**
 * Gives a test that stepped its clock the real one back. The test document draws its frames by a
 * timeout, and one still waiting when the stepped clock goes would keep it from ever drawing another
 * in that file. So every timer left runs first, and any those start in turn. Timers that never run
 * out, such as an interval or a frame that always asks for the next, fail the test.
 */
export const endSteppedClock = () => {
    try {
        for (let round = 0; vi.getTimerCount() > 0; round += 1) {
            if (round === ROUNDS) throw new Error('a timer on the stepped clock never runs out');
            act(() => {
                vi.runOnlyPendingTimers();
            });
        }
    } finally {
        vi.useRealTimers();
    }
};
