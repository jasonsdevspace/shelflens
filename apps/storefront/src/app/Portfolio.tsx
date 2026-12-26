import { attachThemeSwitch } from '@jasonsdevspace/design-kit/controls';
import { DemoFooter, PortfolioStrip, ThemeSwitch } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useEffect, useRef } from 'react';

/*
 * The two pieces of chrome that say whose work this is, the design kit's strip above the masthead
 * and its footer below the content, with ShelfLens's links in them.
 *
 * The strip answers the questions a visitor has on landing, who made this, what it shows and where
 * the code is, and nothing more, so the name in the masthead stays the product's first read. The
 * footer is the exit after a long scroll: a line of links, then what the site counts of a visit
 * and the way to the privacy page, which says in full what the demo keeps, then the theme switch.
 */

export const REPO_URL = 'https://github.com/jasonsdevspace/shelflens';
/** The explainer, beside the demo wherever the demo is served from. */
const ABOUT_URL = `${import.meta.env.BASE_URL}about/`;
/** The page where a visitor searches a file of their own products. */
const TRY_URL = `${import.meta.env.BASE_URL}try/`;
/** The page that says what the demo keeps on the device and what the site counts. */
const PRIVACY_URL = `${import.meta.env.BASE_URL}privacy/`;

/**
 * The footer's link to the page for a visitor's own products, in the words the pages written
 * by hand use.
 */
export const TRY_LINK_WORDS = 'Search your own products';
/** What the site counts of a visit, before the footer's link to the privacy page. */
export const PRIVACY_NOTICE =
    'The site counts visits with Plausible, without a cookie, and never counts a browser that sends Global Privacy Control.';

export const Strip = ({
    tools,
    toolsWaiting = false,
    toolsRoom,
}: {
    readonly tools?: ReactNode;
    /** Whether the demo's switches are on their way, so the strip keeps their room. */
    readonly toolsWaiting?: boolean;
    /** The switches as they will be drawn, held unseen in the room while they are on their way. */
    readonly toolsRoom?: ReactNode;
}) => (
    // The switches' landmark is named Demo, the name the kit gave it before it asked each page for
    // one, so a screen reader finds them where it did. The store's page already tells a visitor
    // without script that it needs JavaScript, so the strip draws no line of its own in the room it
    // keeps for them.
    <PortfolioStrip
        about={ABOUT_URL}
        source={REPO_URL}
        tools={tools}
        toolsLabel="Demo"
        toolsWaiting={toolsWaiting}
        toolsRoom={toolsRoom}
        toolsNoscript=""
    />
);

/**
 * The footer, with its link to the page for a visitor's own products marked on that page. A page
 * that draws it already tells a visitor without script that it needs JavaScript, so the switch adds
 * no line of its own for them.
 */
export const Footer = ({ onTry = false }: { readonly onTry?: boolean | undefined }) => {
    const theme = useRef<HTMLDivElement>(null);
    useEffect(() => (theme.current ? attachThemeSwitch(theme.current) : undefined), []);
    return (
        <DemoFooter
            about={ABOUT_URL}
            source={REPO_URL}
            links={[{ href: TRY_URL, children: TRY_LINK_WORDS, current: onTry }]}
            privacy={PRIVACY_URL}
            notice={PRIVACY_NOTICE}
            tools={<ThemeSwitch ref={theme} waits noscript="" />}
        />
    );
};
