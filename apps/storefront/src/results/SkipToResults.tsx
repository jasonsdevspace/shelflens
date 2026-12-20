/** The id of the products on a page that arranges its results, where the way past the filters leads. */
export const PRODUCTS_ID = 'products';

/**
 * The way past what stands before the results, the filters or the Rules editor, seen only when it has
 * focus. Focus moves by script, so the address and the history stay as they are. It wears
 * design-kit's skip link, which the part around it holds at its own inset.
 */
export const SkipToResults = ({ to }: { readonly to: string }) => (
    <a
        className="dk-skip"
        href={`#${to}`}
        onClick={(event) => {
            event.preventDefault();
            document.getElementById(to)?.focus();
        }}
    >
        Skip to results
    </a>
);
