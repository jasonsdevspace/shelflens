import type { OtherLook } from '../app/Portfolio.jsx';
import { serializeSearchState } from '../app/url.js';
import { useUrlState } from '../app/useUrlState.js';

/**
 * Tarrowby's logo, which the masthead draws inside its link home: a signpost that reads as a T on a
 * yellow tile, and the name beside it. The name is drawn as shapes, so it is the same on every
 * device, over the word itself, which a screen reader hears. The tile keeps its own two colors
 * wherever it is drawn, forced colors included.
 */
export const TarrowbyLogo = () => (
    <>
        <svg className="tarrowby-logo" viewBox="0 0 144 32" aria-hidden="true" focusable="false">
            <rect width="32" height="32" rx="4" fill="#FFC82E" />
            <path d="M5 8h17l5 4-5 4h-5v10h-5V16H5z" fill="#171812" />
            <path
                className="tarrowby-name"
                fillRule="evenodd"
                d="M42 9H52V11.6H48.3V23H45.7V11.6H42ZM56.9 9H60.1L64.1 23H61.3L60.5 20H56.5L55.7 23H52.9ZM58.5 12.9L57.2 17.6H59.8ZM66.1 9H71.5A4.2 4.2 0 0 1 73.2 17.04L76.3 23H73.3L70.5 17.4H68.7V23H66.1ZM68.7 11.5V15H71.3A1.75 1.75 0 0 0 71.3 11.5ZM78.5 9H83.9A4.2 4.2 0 0 1 85.6 17.04L88.7 23H85.7L82.9 17.4H81.1V23H78.5ZM81.1 11.5V15H83.7A1.75 1.75 0 0 0 83.7 11.5ZM95.9 9A5.2 5.2 0 0 1 101.1 14.2V17.8A5.2 5.2 0 0 1 90.7 17.8V14.2A5.2 5.2 0 0 1 95.9 9ZM95.9 11.6A2.6 2.6 0 0 0 93.3 14.2V17.8A2.6 2.6 0 0 0 98.5 17.8V14.2A2.6 2.6 0 0 0 95.9 11.6ZM102.5 9H105.3L107.3 18.4L109.2 9H111.8L113.7 18.4L115.7 9H118.5L115.2 23H112.4L110.5 14.1L108.6 23H105.8ZM120.5 9H125.9A3.7 3.7 0 0 1 128.2 15.6A4 4 0 0 1 126.1 23H120.5ZM123.1 11.4V14.2H125.6A1.4 1.4 0 0 0 125.6 11.4ZM123.1 16.6V20.6H125.8A2 2 0 0 0 125.8 16.6ZM131.3 9H134.2L136.8 14.7L139.4 9H142.3L138.1 17.6V23H135.5V17.6Z"
            />
        </svg>
        <span className="dk-visually-hidden">Tarrowby</span>
    </>
);

/**
 * Tarrowby's line above the results, which says the brand is made up and links to the same page as
 * ShelfLens, on the search the visitor is on. It is there when the store arrives and never changes
 * but for where its link leads, so it is read in its place and is no live region.
 */
export const Banner = ({ otherLook }: { readonly otherLook: OtherLook }) => {
    const [state] = useUrlState();
    return (
        <p className="tarrowby-line">
            Kit for wet fields and long walks. Tarrowby is a{' '}
            <span className="tarrowby-whole">made-up</span> brand.{' '}
            <a href={`${otherLook.href}${serializeSearchState(state)}`}>{otherLook.words}</a>
        </p>
    );
};
