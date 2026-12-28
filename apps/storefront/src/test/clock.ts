import { act } from '@testing-library/react';
import { vi } from 'vitest';

/**
 * Gives a test that stepped its timeouts the real clock back. The test document draws its frames by
 * a timeout, and one still waiting when the stepped clock goes would keep it from ever drawing
 * another in that file. So every timeout left runs first, and any those start in turn. It is for
 * timeouts alone, since an interval would never run out.
 */
export const endSteppedClock = () => {
    while (vi.getTimerCount() > 0) {
        act(() => {
            vi.runOnlyPendingTimers();
        });
    }
    vi.useRealTimers();
};
