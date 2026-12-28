// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import { judge, type Measure } from './gate.js';

const good: Measure = { performance: 0.95, paint: 1800, shift: 0 };

/** Judges a page whose traces come out as given, in order, and counts the traces taken. */
const judging = async (...measures: readonly Partial<Measure>[]) => {
    const trace = vi.fn<() => Promise<Measure>>();
    for (const measure of measures) trace.mockResolvedValueOnce({ ...good, ...measure });
    const { misses, traces } = await judge(trace);
    expect(trace).toHaveBeenCalledTimes(traces);
    return { misses, traces };
};

describe('the performance gate', () => {
    it('takes one trace of a page that passes', async () => {
        expect(await judging({})).toEqual({ misses: [], traces: 1 });
    });

    it.each([
        {
            what: 'fails a score whose better trace is the odd one',
            traces: [{ performance: 0.85 }, { performance: 0.95 }, { performance: 0.85 }],
            misses: ['performance 85'],
        },
        {
            what: 'passes a score whose slow trace is the odd one',
            traces: [{ performance: 0.85 }, { performance: 0.95 }, { performance: 0.93 }],
            misses: [],
        },
        {
            what: 'passes a paint whose slow traces are not the middle',
            traces: [{ paint: 2600 }, { paint: 2400 }, { paint: 2300 }],
            misses: [],
        },
        {
            what: 'fails a shift past the gate in two traces',
            traces: [{ shift: 0.2 }, { shift: 0 }, { shift: 0.12 }],
            misses: ['layout shift 0.120'],
        },
    ])('$what', async ({ traces, misses }) => {
        expect(await judging(...traces)).toEqual({ misses, traces: 3 });
    });
});
