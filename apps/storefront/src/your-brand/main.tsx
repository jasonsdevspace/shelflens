import '../styles.css';
// After the store's sheet, since both set tokens on the root with the same weight, and the later
// one wins.
import './tokens.css';
import './page.css';

import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { startAnalytics } from '../analytics.js';
import { App } from '../App.jsx';
import { controlledByWorker } from '../worker/register.js';
import { Banner, JasonbyLogo, jasonbySuggestion } from './Jasonby.jsx';
import { MastheadRoom, ViewerRoom } from './Rooms.jsx';

/**
 * The page at your-brand/, the same store as another brand. It is the store's own App over the
 * demo's worker, API and rules, and what makes it Jasonby is its tokens, its logo, its line
 * above the results and how it draws a suggested product. It offers no tour, since the tour's stops
 * tell ShelfLens's story.
 */
startAnalytics();

const base = import.meta.env.BASE_URL;
const root = document.getElementById('root');
if (!root) throw new Error('the page has no root element');

/** The store as ShelfLens, which the banner and the footer both lead back to. */
const shelfLens = { href: base, words: 'See this page as ShelfLens' };

// The build puts the page's first screen in its HTML, and the page hydrates it rather than drawing
// it again, so the waiting lines in it keep their elements and their wait.
const render = (ready: Promise<void>) => {
    hydrateRoot(
        root,
        <StrictMode>
            <StatusProvider>
                <App
                    apiUrl={`${base}graphql`}
                    eventsUrl={`${base}events`}
                    rulesUrl={`${base}rules`}
                    ready={ready}
                    brand={<JasonbyLogo />}
                    room={<MastheadRoom />}
                    toolsRoom={<ViewerRoom />}
                    parts={{ suggestion: jasonbySuggestion }}
                    banner={<Banner otherLook={shelfLens} />}
                    otherLook={shelfLens}
                />
            </StatusProvider>
        </StrictMode>
    );
};

// In development the dev server answers the API. In production the worker does.
render(import.meta.env.DEV ? Promise.resolve() : controlledByWorker(`${base}sw.js`, base));
