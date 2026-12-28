/**
 * What a page must reach on a first visit, and how the Lighthouse audit
 * judges it. One trace on a shared machine can be slow for reasons of its
 * own, so a page that misses is measured twice more, whatever the second
 * trace says, and each figure is judged on the middle of its three. Two
 * traces have no middle, and stopping at two would let the better one decide.
 */

export const GATE = {
    /** The lowest performance score a page may have. */
    performance: 0.9,
    /** The largest paint, in milliseconds, within which a visit counts as good. */
    paint: 2500,
    /** The layout shift past which a visit no longer counts as good. */
    shift: 0.1,
};

export interface Measure {
    readonly performance: number;
    readonly paint: number;
    readonly shift: number;
}

/** What a measure misses of the gate, each in a few words, or nothing when it passes. */
const missed = ({ performance, paint, shift }: Measure): readonly string[] => [
    ...(performance < GATE.performance
        ? [`performance ${String(Math.round(performance * 100))}`]
        : []),
    ...(paint > GATE.paint ? [`largest paint ${String(Math.round(paint))} ms`] : []),
    ...(shift > GATE.shift ? [`layout shift ${shift.toFixed(3)}`] : []),
];

/** The middle of three figures. */
const middle = (a: number, b: number, c: number): number =>
    Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

/** Measures a page once, or three times when it misses, and says what the result misses. */
export const judge = async (
    trace: () => Promise<Measure>
): Promise<{ judged: Measure; misses: readonly string[]; traces: number }> => {
    const first = await trace();
    if (missed(first).length === 0) return { judged: first, misses: [], traces: 1 };
    const second = await trace();
    const third = await trace();
    const judged = {
        performance: middle(first.performance, second.performance, third.performance),
        paint: middle(first.paint, second.paint, third.paint),
        shift: middle(first.shift, second.shift, third.shift),
    };
    return { judged, misses: missed(judged), traces: 3 };
};
