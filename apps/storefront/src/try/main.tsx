import '../styles.css';
import './try.css';

import { StrictMode } from 'react';
import { hydrateRoot } from 'react-dom/client';

import { startAnalytics } from '../analytics.js';
import { reloadWhenSent } from '../app/reload.js';
import { hostConfig } from '../widget/host-config.js';
import { browserHost, controlledByWorker, OnlyOnTheBuiltSite } from '../worker/register.js';
import { loadReader } from './load-reader.js';
import { TryPage } from './TryPage.jsx';

/**
 * The page at try/, for a visitor's own catalog. It registers the site's
 * worker again, under this page's own path, as the store for a visitor's
 * catalog, and waits until that worker, not the demo's, is in charge. It is
 * registered exactly as the store's page registers its own, so the two pages
 * never replace each other's worker.
 */
const config = hostConfig(import.meta.env.BASE_URL, 'try');
const base = config.scope;
const root = document.getElementById('root');
if (!root) throw new Error('the page has no root element');

startAnalytics();

const ready = import.meta.env.DEV
    ? Promise.reject(new OnlyOnTheBuiltSite())
    : controlledByWorker(config.scriptUrl, base, browserHost(reloadWhenSent));

const reader = loadReader();

// The build puts the page's first screen in its HTML, and the page hydrates it rather than drawing
// it again, so the waiting lines in it keep their elements and their wait.
hydrateRoot(
    root,
    <StrictMode>
        <TryPage ready={ready} reader={reader} base={base} />
    </StrictMode>
);
