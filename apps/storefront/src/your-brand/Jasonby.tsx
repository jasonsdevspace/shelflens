import type { OtherLook } from '../app/Portfolio.jsx';
import { serializeSearchState } from '../app/url.js';
import { useUrlState } from '../app/useUrlState.js';

/**
 * Jasonby's logo, which the masthead draws inside its link home: a signpost that reads as a J on a
 * yellow tile, and the name beside it. The name is drawn as shapes, so it is the same on every
 * device, over the word itself, which a screen reader hears. The tile keeps its own two colors
 * wherever it is drawn, forced colors included.
 */
export const JasonbyLogo = () => (
    <>
        <svg className="jasonby-logo" viewBox="0 0 124 32" aria-hidden="true" focusable="false">
            <rect width="32" height="32" rx="4" fill="#FFC82E" />
            <path
                d="M11 5H22L27 8.5L22 12H20V20A7 7 0 0 1 6 20V18H11V20A2 2 0 0 0 15 20V12H11Z"
                fill="#171812"
            />
            <path
                className="jasonby-name"
                fillRule="evenodd"
                d="M48.2 9H50.8V18.6A4.4 4.4 0 0 1 42 18.6V18H44.6V18.6A1.8 1.8 0 0 0 48.2 18.6ZM55.8 9H59L63 23H60.2L59.4 20H55.4L54.6 23H51.8ZM57.4 12.9L56.1 17.6H58.7ZM73.2 13.15A4.15 4.15 0 0 0 69.05 9H68.15A4.15 4.15 0 0 0 68.15 17.3H69.05A1.55 1.55 0 0 1 69.05 20.4H68.15A1.55 1.55 0 0 1 66.6 18.85H64A4.15 4.15 0 0 0 68.15 23H69.05A4.15 4.15 0 0 0 69.05 14.7H68.15A1.55 1.55 0 0 1 68.15 11.6H69.05A1.55 1.55 0 0 1 70.6 13.15ZM80.1 9A5.2 5.2 0 0 1 85.3 14.2V17.8A5.2 5.2 0 0 1 74.9 17.8V14.2A5.2 5.2 0 0 1 80.1 9ZM80.1 11.6A2.6 2.6 0 0 0 77.5 14.2V17.8A2.6 2.6 0 0 0 82.7 17.8V14.2A2.6 2.6 0 0 0 80.1 11.6ZM87.4 9H90.3L94.8 17.8V9H97.4V23H94.5L90 14.2V23H87.4ZM99.7 9H105.1A3.7 3.7 0 0 1 107.4 15.6A4 4 0 0 1 105.3 23H99.7ZM102.3 11.4V14.2H104.8A1.4 1.4 0 0 0 104.8 11.4ZM102.3 16.6V20.6H105A2 2 0 0 0 105 16.6ZM110.5 9H113.4L116 14.7L118.6 9H121.5L117.3 17.6V23H114.7V17.6Z"
            />
        </svg>
        <span className="dk-visually-hidden">Jasonby</span>
    </>
);

/**
 * Jasonby's line above the results, which says the brand is made up and links to the same page as
 * ShelfLens, on the search the visitor is on. It is there when the store arrives and never changes
 * but for where its link leads, so it is read in its place and is no live region.
 */
export const Banner = ({ otherLook }: { readonly otherLook: OtherLook }) => {
    const [state] = useUrlState();
    return (
        <p className="jasonby-line">
            Kit for wet fields and long walks. Jasonby is a{' '}
            <span className="jasonby-whole">made-up</span> brand.{' '}
            <a href={`${otherLook.href}${serializeSearchState(state)}`}>{otherLook.words}</a>
        </p>
    );
};
