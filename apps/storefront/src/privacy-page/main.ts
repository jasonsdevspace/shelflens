import { attachThemeSwitch } from '@jasonsdevspace/design-kit/controls';

import { startAnalytics } from '../analytics.js';

/**
 * The privacy page. Like the explainer, it links its style sheet from the page itself, and its
 * script runs only the footer's theme switch and the visit counter it describes, under the same
 * rules as every other page.
 */
startAnalytics();
attachThemeSwitch(document.body);
