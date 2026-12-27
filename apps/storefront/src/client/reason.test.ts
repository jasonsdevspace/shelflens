// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { reasonOf } from './reason.js';

const answer = (body: string) => new Response(body, { status: 400 });

describe('the reason a host gives', () => {
    it('is the first error’s message, in the API’s shape', async () => {
        expect(
            await reasonOf(answer(JSON.stringify({ errors: [{ message: 'no such product' }] })))
        ).toBe('no such product');
    });

    it.each([
        { status: 500, message: 'Something went wrong on our side.' },
        { status: 503, message: 'the store is not ready' },
    ])(
        'is nothing for a $status, a failure of the host’s own, which says nothing a visitor can act on',
        async ({ status, message }) => {
            const failed = new Response(JSON.stringify({ errors: [{ message }] }), { status });
            expect(await reasonOf(failed)).toBeUndefined();
        }
    );

    it('is nothing when the body is not that shape, has no message, or is not JSON', async () => {
        for (const body of [
            '{"error":"x"}',
            '{"errors":[]}',
            '{"errors":[{"message":""}]}',
            'null',
            '<html>',
        ]) {
            expect(await reasonOf(answer(body)), body).toBeUndefined();
        }
    });
});
