import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, afterEach, describe, expect, it } from 'vitest';

import { SOURCE_CONDITION } from '../../../source-condition.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const main = fileURLToPath(new URL('./main.ts', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'shelflens-main-'));

/** The servers started, so one a test gave up on is stopped rather than left running. */
const children = new Set<ChildProcess>();

afterEach(() => {
    for (const child of children) child.kill('SIGKILL');
    children.clear();
});

afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
});

/**
 * Only what Node needs to run, so a setting exported in the shell that runs the tests, or a
 * debugger's NODE_OPTIONS, never reaches the server under test.
 */
const quietEnvironment = (): NodeJS.ProcessEnv => {
    const kept: NodeJS.ProcessEnv = {};
    for (const name of ['PATH', 'HOME', 'TMPDIR', 'SYSTEMROOT']) {
        const value = process.env[name];
        if (value !== undefined) kept[name] = value;
    }
    return kept;
};

/** A rules file holding the given JSON, for `RULES` to name. */
const rulesFile = (name: string, json: unknown): string => {
    const path = join(scratch, name);
    writeFileSync(path, JSON.stringify(json));
    return path;
};

interface Run {
    readonly listened: boolean;
    readonly stdout: string;
    readonly stderr: string;
}

/**
 * Runs the server from its source under the given settings, stopping it once it says it is
 * listening and `ask` has had its answers from the address it named, and whether it listened and
 * what it wrote.
 */
const run = (
    settings: Record<string, string>,
    ask: (address: string) => Promise<void> = () => Promise.resolve()
): Promise<Run> =>
    new Promise((resolve, reject) => {
        const child = spawn(
            process.execPath,
            ['--import', 'tsx', `--conditions=${SOURCE_CONDITION}`, main],
            { cwd: root, env: { ...quietEnvironment(), PORT: '0', PRODUCTS: '50', ...settings } }
        );
        children.add(child);
        let stdout = '';
        let stderr = '';
        let listened = false;
        child.stdout.on('data', (chunk: Buffer) => {
            stdout += chunk.toString('utf8');
            const at = /listening on (\S+),/.exec(stdout)?.[1];
            if (!listened && at !== undefined) {
                listened = true;
                ask(`http://${at}`)
                    .catch(reject)
                    .finally(() => child.kill());
            }
        });
        child.stderr.on('data', (chunk: Buffer) => {
            stderr += chunk.toString('utf8');
        });
        child.on('error', reject);
        child.on('close', () => {
            children.delete(child);
            resolve({ listened, stdout, stderr });
        });
    });

/** What a page on the given origin is told when it asks for the rules or the events. */
const statusOf = async (address: string, path: string, origin?: string) => {
    const response = await fetch(`${address}/${path}`, {
        method: path === 'events' ? 'POST' : 'GET',
        ...(path === 'events' && { body: '[]' }),
        ...(origin !== undefined && { headers: { origin } }),
    });
    return response.status;
};

describe('starting the server', () => {
    it.each([
        ['with no settings', {}],
        ['with a HOST that is set to nothing', { HOST: '' }],
        ['with EDIT_RULES set to false', { EDIT_RULES: 'false' }],
    ])(
        'listens on this computer alone and keeps no rules, %s',
        async (_case, settings) => {
            const answers: number[] = [];
            const started = await run(settings, async (address) => {
                answers.push(await statusOf(address, 'rules'), await statusOf(address, 'health'));
            });
            expect(started.stdout).toMatch(/^listening on 127\.0\.0\.1:\d+,/);
            expect(started.stdout).not.toContain('open to');
            expect(answers).toEqual([404, 200]);
        },
        30_000
    );

    it('listens on the address it is given, and takes rules once told to', async () => {
        const answers: number[] = [];
        const started = await run({ HOST: '0.0.0.0', EDIT_RULES: 'true' }, async (address) => {
            answers.push(await statusOf(address, 'rules'));
        });
        expect(started.stdout).toMatch(/^listening on 0\.0\.0\.0:\d+,/);
        expect(answers).toEqual([200]);
    }, 30_000);

    it('takes the store’s own origin on its own, and opens to no other', async () => {
        const answers: number[] = [];
        const started = await run({ OWN_ORIGIN: 'https://shop.example' }, async (address) => {
            answers.push(
                await statusOf(address, 'events', 'https://shop.example'),
                await statusOf(address, 'events', 'https://other.example')
            );
        });
        expect(started.stdout).not.toContain('open to');
        expect(answers).toEqual([204, 403]);
    }, 30_000);

    it('stops before it listens when other origins may use the rules and none are kept', async () => {
        const started = await run({ ORIGINS: 'https://a.example', ORIGIN_PATHS: 'rules' });
        expect(started.listened).toBe(false);
        expect(started.stderr).toContain(
            'ORIGIN_PATHS holds rules, which EDIT_RULES=true turns on'
        );
    }, 30_000);

    it('listens when the rules file and the origin settings are each what they claim', async () => {
        const started = await run({
            RULES: rulesFile('none.json', { rules: [] }),
            ORIGINS: 'https://a.example',
            ORIGIN_PATHS: 'graphql,events',
            OWN_ORIGIN: 'https://shop.example',
        });
        expect(started.stderr).toBe('');
        expect(started.listened).toBe(true);
    }, 30_000);

    it('stops before it listens when the rules file is not of the shape the demo ships', async () => {
        const started = await run({ RULES: rulesFile('misshapen.json', { rules: {} }) });
        expect(started.listened).toBe(false);
        expect(started.stderr).toContain('the rules file has no "rules" array');
    }, 30_000);

    it('stops before it listens when a rule names a product the catalog has not got', async () => {
        const started = await run({
            RULES: rulesFile('ghost.json', { rules: [{ id: 'ghost', pin: ['SL-99999'] }] }),
        });
        expect(started.listened).toBe(false);
        expect(started.stderr).toContain('rule ghost names a document that does not exist');
    }, 30_000);

    it.each(['file:///etc/hosts', 'shop.example'])(
        'stops before it listens when an allowed origin, such as %s, is not an origin',
        async (entry) => {
            const started = await run({ ORIGINS: `https://a.example,${entry}` });
            expect(started.listened).toBe(false);
            expect(started.stderr).toContain(
                `ORIGINS holds something that is not an origin: ${entry}`
            );
        },
        30_000
    );

    it('stops before it listens when the store’s own origin is not an origin', async () => {
        const started = await run({
            ORIGINS: 'https://a.example',
            OWN_ORIGIN: 'file:///etc/hosts',
        });
        expect(started.listened).toBe(false);
        expect(started.stderr).toContain(
            'OWN_ORIGIN holds something that is not an origin: file:///etc/hosts'
        );
    }, 30_000);

    it('stops before it listens when an origin path is not a path the store has', async () => {
        const started = await run({
            ORIGINS: 'https://a.example',
            ORIGIN_PATHS: 'graphql,catalog',
        });
        expect(started.listened).toBe(false);
        expect(started.stderr).toContain(
            'ORIGIN_PATHS holds a path the store has not got: catalog'
        );
    }, 30_000);
});
