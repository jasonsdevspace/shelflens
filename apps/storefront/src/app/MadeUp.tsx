/**
 * What every design but the store's own says of itself: that its brand is made up, with the way to
 * the guide on building one. Each design says it once on every page, in an element and a place of
 * its own, and the words are here so they are the same in all of them. Each design's page is one
 * folder down from the store, as the guide is.
 */
export const MadeUp = ({ name }: { readonly name: string }) => (
    <>
        {name} is a <span className="made-up">made-up</span> brand.{' '}
        <a className="made-up" href="../customize/">
            See how it&apos;s built
        </a>
    </>
);
