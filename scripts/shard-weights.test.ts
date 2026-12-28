import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { jobsOf } from './workflow-text.js';

/*
 * The browser tests are split by weights, so the jobs that run them take about the same time.
 * Playwright's documentation does not name the variable the weights go in. An upgrade that dropped
 * it would split the tests evenly again with no error, and a pull request would wait longer. The
 * storefront's own tests need a build before they can be listed, so a hundred empty ones stand in.
 */

const NAME = 'PWTEST_SHARD_WEIGHTS';
const TESTS = 100;
/** Each test starts Playwright a few times, which a slow machine can take longer over than usual. */
const TIMEOUT = { timeout: 30_000 };
const root = join(import.meta.dirname, '..');
const job = jobsOf(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')).get('browser');
const weights = new RegExp(`^ +${NAME}: '([\\d:]+)'$`, 'm').exec(job ?? '')?.[1] ?? '';
const shares = weights.split(':').map(Number);

describe('the weights the browser tests are split by', () => {
    const playwright = dirname(createRequire(import.meta.url).resolve('@playwright/test'));
    let folder = '';

    beforeAll(() => {
        folder = mkdtempSync(join(tmpdir(), 'shards-'));
        writeFileSync(
            join(folder, 'playwright.config.mjs'),
            'export default { fullyParallel: true };'
        );
        writeFileSync(
            join(folder, 'empty.spec.mjs'),
            `import { test } from ${JSON.stringify(pathToFileURL(join(playwright, 'index.mjs')).href)};
            for (let at = 0; at < ${String(TESTS)}; at += 1) test('empty ' + at, () => {});`
        );
    });

    afterAll(() => {
        rmSync(folder, { recursive: true, force: true });
    });

    const listed = (part: number, split: string): string[] =>
        execFileSync(
            process.execPath,
            [
                join(playwright, 'cli.js'),
                'test',
                '--list',
                `--shard=${String(part)}/${String(shares.length)}`,
            ],
            { cwd: folder, env: { ...process.env, [NAME]: split }, encoding: 'utf8' }
        )
            .split('\n')
            .filter((line) => line.includes('›'));

    it('are one for each job, and are read by the installed Playwright', TIMEOUT, () => {
        const parts = /^ +shard: \[([\d, ]+)\]$/m.exec(job ?? '')?.[1]?.split(', ') ?? [];
        expect(shares).toHaveLength(parts.length);
        const heaviest = shares.indexOf(Math.max(...shares)) + 1;
        const even = listed(heaviest, '').length;
        expect(even).toBeGreaterThan(0);
        expect(listed(heaviest, weights).length).toBeGreaterThan(even);
    });

    it('leave every test in exactly one job', TIMEOUT, () => {
        const all = shares.flatMap((_, at) => listed(at + 1, weights));
        expect(all).toHaveLength(TESTS);
        expect(new Set(all).size).toBe(TESTS);
    });
});
