import { vi } from 'vitest';

/* The network between the store and its API, for a test that has the store's answers fail or wait. */

/** The variables a request to the store carries, which it sends in the address or the body. */
const variablesOf = (input: RequestInfo | URL, init?: RequestInit): unknown => {
    if (typeof init?.body === 'string') {
        const body: unknown = JSON.parse(init.body);
        return typeof body === 'object' && body && 'variables' in body ? body.variables : undefined;
    }
    const sent = new URL(input instanceof Request ? input.url : input).searchParams;
    return JSON.parse(sent.get('variables') ?? '{}');
};

/**
 * The store's network, which a test can take down for every request or for the searches alone, and
 * the variables each search carried. It is set before the store opens, since its client keeps the
 * fetch it was made with.
 */
export const network = () => {
    const served = globalThis.fetch;
    /** The results asked for, without the search box's own requests, which can land between them. */
    const asked: unknown[] = [];
    const net = {
        up: true,
        searches: true,
        asked,
        holds: (_variables: object) => false,
        landed: () => {},
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        const variables = variablesOf(input, init);
        const searching =
            typeof variables === 'object' && variables !== null && 'input' in variables;
        if (searching) net.asked.push(variables);
        if (searching && net.holds(variables)) {
            // Held past its abort, as an answer already on its way is.
            return new Promise<void>((land) => {
                net.landed = land;
            }).then(() => served(input));
        }
        return net.up && (net.searches || !searching)
            ? served(input, init)
            : Promise.reject(new TypeError('no answer'));
    });
    return net;
};
