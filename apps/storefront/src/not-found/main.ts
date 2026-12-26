import { attachThemeSwitch } from '@jasonsdevspace/design-kit/controls';

/**
 * The not-found page. It attaches the footer's theme switch and nothing else. It never starts the
 * visit counter, which would send the address the visitor typed.
 */
attachThemeSwitch(document.body);
