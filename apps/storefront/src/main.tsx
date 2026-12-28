import './styles.css';

import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { startAnalytics } from './analytics.js';
import { App } from './App.jsx';
import { reloadPage, wouldBeSame } from './app/reload.js';
import { STORE_ROOM } from './app/StoreRoom.jsx';
import { GUIDED_TOUR } from './tour/guided.js';
import { browserHost, controlledByWorker } from './worker/register.js';

startAnalytics();

const base = import.meta.env.BASE_URL;
const root = document.getElementById('root');
if (!root) throw new Error('the page has no root element');

// The links to the demo's designs, which only the page's HTML holds.
const designs = root.querySelector('.designs')?.innerHTML;

// The build puts the page's first screen in its HTML, and the store hydrates it rather than drawing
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
                    tour={GUIDED_TOUR}
                    room={STORE_ROOM}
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
