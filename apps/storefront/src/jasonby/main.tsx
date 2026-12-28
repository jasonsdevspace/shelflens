import '../styles.css';
// After the store's sheet, since both set tokens on the root with the same weight, and the later
// one wins.
import './tokens.css';
import './font.css';
import '../results/filter-row.css';
import './page.css';

import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { startAnalytics } from '../analytics.js';
import { App } from '../App.jsx';
import { reloadPage, wouldBeSame } from '../app/reload.js';
import { browserHost, controlledByWorker } from '../worker/register.js';
import { Banner, jasonbyCard, jasonbyLayout, JasonbyLogo, jasonbySuggestion } from './Jasonby.jsx';
import { jasonbyRoom } from './Rooms.jsx';

/**
 * The page at jasonby/, the same store as another brand. It is the store's own App over the
 * demo's worker, API and rules, and what makes it Jasonby is its tokens, its logo, its header, how
 * it arranges the results with its own line beside their heading, and how it draws a suggested
 * product. It offers no tour, since the tour's stops tell ShelfLens's story.
 */
startAnalytics();

// Firefox starts on no other face while the headings' own is on its way, the ones that stand in for
// it included, so they are asked for here. Each is on the device or is not, and nothing is fetched.
document.fonts.load("600 1em 'Jasonby Arial', 'Jasonby Roboto'").catch(() => undefined);

const base = import.meta.env.BASE_URL;
const root = document.getElementById('root');
if (!root) throw new Error('the page has no root element');

// The links to the demo's designs, which only the page's HTML holds.
const designs = root.querySelector('.designs')?.innerHTML;

// The logo's shapes, which only the page's HTML holds.
const logo = root.querySelector('.jasonby-logo')?.innerHTML ?? '';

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
                    brand={<JasonbyLogo shapes={logo} />}
                    room={jasonbyRoom}
                    parts={{
                        suggestion: jasonbySuggestion,
                        card: jasonbyCard,
                        layout: jasonbyLayout,
                    }}
                    banner={<Banner />}
                    designs={designs}
                />
            </StatusProvider>
        </StrictMode>
    );
};

// In development the dev server answers the API. In production the worker does.
render(
    import.meta.env.DEV
        ? Promise.resolve()
        : controlledByWorker(
              `${base}sw.js`,
              base,
              browserHost(reloadPage, (visit) => wouldBeSame(import.meta.url, visit))
          )
);
