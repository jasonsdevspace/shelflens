import { attachThemeSwitch } from '@jasonsdevspace/design-kit/controls';

import { startAnalytics } from '../analytics.js';
import { quietTourOnStoreLinks } from './quiet-tour.js';

/**
 * The explainer page. Its style sheet is linked from the page itself, so
 * the explainer and the store share one small file, with the visit counter and
 * the footer's theme switch in it, which the browser keeps for both. The one
 * thing the page needs of its own is to keep the tour from opening over the
 * thing a reader was sent into the store to see.
 */
startAnalytics();
attachThemeSwitch(document.body);
quietTourOnStoreLinks(document, window.location);
