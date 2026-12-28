import { useRef, useState } from 'react';

import { NARROW, useMediaQuery } from '../app/useMediaQuery.js';
import type { GuidedTour } from './guided.js';
import { hasSeenTour, keepTourStop, keptTourStop, markTourSeen } from './seen.js';

/**
 * Where the tour is a sheet across the bottom rather than a box in the corner, as the styles have
 * it: on a phone, and on a screen too short for the box, such as a phone held sideways.
 */
const SHEET = `${NARROW}, (max-height: 30rem)`;

/**
 * Whether the tour is open, which stop it is on, and the ways to open and
 * close it. A first visit opens it where the page brings the tour, or on a phone
 * offers it in a short bar.
 */
export const useTour = (tour: GuidedTour | undefined) => {
    const [touring, setTouring] = useState(() => tour !== undefined && !hasSeenTour());
    // The stop last shown, kept in the browser so a reload resumes it.
    const [tourStop, setStop] = useState(() =>
        keptTourStop((tour?.stops ?? []).map((stop) => stop.id))
    );
    const setTourStop = (index: number) => {
        keepTourStop(tour?.stops[index]?.id ?? '');
        setStop(index);
    };
    // Whether the panel was asked for, as opposed to opening itself on a first visit.
    const [tourAsked, setTourAsked] = useState(false);
    // A phone's first visit offers the tour in a short bar, and opens the sheet only on Start.
    // Whether it is a phone is settled as the page opens, so turning it never swaps the two.
    const inSheet = useMediaQuery(SHEET);
    const [onPhone] = useState(inSheet);
    const offering = touring && !tourAsked && onPhone;
    // The Tour button opens and closes the sheet. While the bar only offers it, the sheet is closed.
    const sheetOpen = touring && !offering;
    const tourButton = useRef<HTMLButtonElement>(null);
    const openTour = () => {
        setTourAsked(true);
        setTouring(true);
    };
    const closeTour = () => {
        markTourSeen();
        setTouring(false);
        tourButton.current?.focus();
    };
    return {
        touring,
        offering,
        sheetOpen,
        tourStop,
        setTourStop,
        tourAsked,
        tourButton,
        openTour,
        closeTour,
    };
};
