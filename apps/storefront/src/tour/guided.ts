import { type Stop, STOPS } from './stops.js';
import { TourPlace, TourToggle } from './Tour.jsx';

/**
 * The guided tour as a page hands it to the store. The store takes it from the page that offers it
 * rather than importing it, so a page without one, such as the one for a visitor's own catalog,
 * downloads none of it.
 */
export interface GuidedTour {
    readonly stops: readonly Stop[];
    readonly Place: typeof TourPlace;
    readonly Toggle: typeof TourToggle;
}

export const GUIDED_TOUR: GuidedTour = { stops: STOPS, Place: TourPlace, Toggle: TourToggle };
