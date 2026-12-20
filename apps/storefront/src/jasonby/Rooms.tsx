import { roomFor } from '../app/PageTop.jsx';
import type { Arriving } from '../app/parts.js';
import { EMPTY_STATE } from '../app/url.js';
import { ExplainSwitch, RulesSwitch } from '../results/Toolbar.jsx';

/** A press on a button held unseen, which nothing can make. */
const still = () => {};

/**
 * What Jasonby's page waits for. It has no tour, and its strip holds Explain ranking and Rules,
 * which are the store's own buttons, so their room is the one they take.
 */
export const jasonbyRoom: Arriving = {
    ...roomFor(),
    explain: <ExplainSwitch state={EMPTY_STATE} navigate={still} />,
    rules: <RulesSwitch state={EMPTY_STATE} navigate={still} />,
};
