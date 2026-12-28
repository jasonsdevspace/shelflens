import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { repositoryFiles } from './repository.mjs';
import { runStep } from './run-step.js';
import { sayError, sayStopped } from './summary.mjs';

/*
 * GitHub shows a failed step on the run's page as an exit code alone, unless a line it prints is
 * marked as an error. The checks the release and the package job make of their own each run here on
 * a failing input, and mark their reason in a line of its own. The release script's own test holds
 * its line. The last test reads every stop, so one added later is marked too.
 */

const root = join(import.meta.dirname, '..');
const FLOOR = 'packages/engine/smoke/floor.mjs';

describe("a failed check's reason, as the runner reads it", () => {
    const agree = 'Check tag, version, changelog and branch';
    const agreeing = {
        'packages/engine/package.json': '{"version":"1.2.3"}',
        'packages/engine/CHANGELOG.md': '# Changelog\n\n## 1.2.3\n\n## 1.2.2\n',
    };
    const TAG = 'engine-v1.2.3';
    const onMain = 'git() { return 0; }';

    it('is nothing where the tag, the version, the changelog and the branch agree', () => {
        const given = { files: agreeing, env: { TAG }, before: onMain };
        expect(runStep('release', 'agree', agree, given)).toEqual({ status: 0, commands: [] });
    });

    // The runner turns %0A in a marked line back into a line break, and %25 into the sign alone.
    it.each([
        ['belongs to no package', 'other-v1.2.3', 'other-v1.2.3'],
        ['holds an escaped line break', 'other%0Av1', 'other%250Av1'],
    ])('names a tag that %s', (_name, tag, printed) => {
        const given = { files: agreeing, env: { TAG: tag }, before: onMain };
        expect(runStep('release', 'agree', agree, given)).toEqual({
            status: 1,
            commands: [
                `::error::${printed} names no package this workflow releases, only engine and storefront`,
            ],
        });
    });

    it('keeps an escaped line break in a version from breaking the line', () => {
        const named = (files: Record<string, string>) =>
            runStep('release', 'agree', agree, {
                files: { ...agreeing, ...files },
                env: { TAG: 'engine-v1%0A2' },
                before: onMain,
            }).commands;
        expect(named({ 'packages/engine/package.json': '{"version":"3%0D4"}' })).toEqual([
            '::error::the tag says 1%250A2 but packages/engine/package.json says 3%250D4',
        ]);
        expect(named({ 'packages/engine/package.json': '{"version":"1%0A2"}' })).toEqual([
            '::error::packages/engine/CHANGELOG.md has no entry for 1%250A2',
        ]);
    });

    it.each<[string, Record<string, string>, string, string]>([
        [
            'a version that holds a command',
            { 'packages/engine/package.json': '{"version":"1\\n::warning::x\\r::warning::y"}' },
            onMain,
            'the tag says 1.2.3 but packages/engine/package.json says 1 ::warning::x ::warning::y',
        ],
        [
            'an entry for a longer version alone',
            { 'packages/engine/CHANGELOG.md': '# Changelog\n\n## 1.2.30\n' },
            onMain,
            'packages/engine/CHANGELOG.md has no entry for 1.2.3',
        ],
        ['a commit off main', {}, 'git() { return 1; }', 'the tagged commit is not on main'],
    ])('names %s', (_name, change, before, reason) => {
        const given = { files: { ...agreeing, ...change }, env: { TAG }, before };
        expect(runStep('release', 'agree', agree, given)).toEqual({
            status: 1,
            commands: [`::error::${reason}`],
        });
    });

    const tarball = 'package/jasonsdevspace-shelflens-1.2.3.tgz';
    /** Runs the staging step on an artifact's files, with npm standing in to say that it staged. */
    const stage = (files: Record<string, string>, SHA256: string) =>
        runStep('release', 'publish', 'Stage the version on npm with provenance', {
            files,
            env: { VERSION: '1.2.3', PRERELEASE: 'false', SHA256 },
            before: 'npm() { if [ "$1" = view ]; then return 1; fi; echo "::notice::staged"; }',
        });

    it.each<[string, Record<string, string>, string, string]>([
        [
            'an artifact that holds other files',
            { 'package/::warning::a\nb%0Ac.tgz': '' },
            'a'.repeat(64),
            'the packed engine is not 1.2.3, the artifact holds: ::warning::a b%250Ac.tgz',
        ],
        [
            'a checksum the checks never gave',
            { [tarball]: '' },
            '',
            'the checks reported no checksum for the packed engine',
        ],
        [
            'a tarball that is not the one the checks proved',
            { [tarball]: 'swapped' },
            'a'.repeat(64),
            'the packed engine does not match the checksum the checks reported',
        ],
    ])('names %s, and stages nothing', (_name, files, SHA256, reason) => {
        expect(stage(files, SHA256)).toEqual({ status: 1, commands: [`::error::${reason}`] });
    });

    it('stages the tarball the checks proved', () => {
        const proved = createHash('sha256').update('proved').digest('hex');
        expect(stage({ [tarball]: 'proved' }, proved)).toEqual({
            status: 0,
            commands: ['::notice::staged'],
        });
    });

    it('names an npm that is not the pinned one, and installs nothing', () => {
        expect(
            runStep('release', 'publish', 'Use a pinned npm', {
                env: { NPM_VERSION: '1.0.0', NPM_INTEGRITY: 'sha512-x' },
                before: 'curl() { echo other > "$RUNNER_TEMP/npm-1.0.0.tgz"; }; npm() { echo "::notice::ran"; }',
            })
        ).toEqual({
            status: 1,
            commands: ['::error::npm 1.0.0 does not match its pinned checksum'],
        });
    });

    it.each([
        [
            'two tarballs',
            'touch "$RUNNER_TEMP/jasonsdevspace-shelflens-1.tgz" "$RUNNER_TEMP/jasonsdevspace-shelflens-2.tgz"',
            'packing did not make exactly one tarball',
        ],
        ['no tarball', ':', 'packing did not make exactly one tarball'],
        [
            'a tarball with no build',
            'if [ "$1" = pack ]; then echo a > a; tar -czf "$RUNNER_TEMP/jasonsdevspace-shelflens-1.tgz" a; fi',
            'the packed tarball holds no dist',
        ],
    ])('names %s', (_name, npm, reason) => {
        expect(runStep('ci', 'floor', 'Pack the engine', { before: `npm() { ${npm}; }` })).toEqual({
            status: 1,
            commands: [`::error::${reason}`],
        });
    });

    it('names how the browser test jobs ended, unless every one of them passed', () => {
        const ended = (RESULT: string) =>
            runStep('ci', 'browser-tests', 'Every browser test job passed', { env: { RESULT } });
        expect(ended('success')).toEqual({ status: 0, commands: [] });
        for (const result of ['failure', 'cancelled', 'skipped', ''])
            expect(ended(result), result).toEqual({
                status: 1,
                commands: [
                    `::error::the browser test jobs ended as ${result || 'nothing'}, and every one has to pass`,
                ],
            });
    });

    it('names an engines field the oldest Node cannot be read from', () => {
        expect(
            runStep('ci', 'floor', 'Find the oldest supported Node', {
                files: {
                    'packages/engine/package.json': '{"engines":{"node":"22 || 24"}}',
                    [FLOOR]: readFileSync(join(root, FLOOR), 'utf8'),
                },
            })
        ).toEqual({
            status: 1,
            commands: ['::error::engines.node is not a range the oldest Node check can read'],
        });
    });

    it('names what the installed engine failed, and still fails', () => {
        // Outside the job no Node is named for the run, which is the first thing it holds.
        const { status, stderr } = spawnSync(
            process.execPath,
            [join(root, 'packages/engine/smoke/consumer.mjs')],
            { encoding: 'utf8', env: { PATH: process.env['PATH'] ?? '' } }
        );
        expect(status).toBe(1);
        expect(stderr).toContain('AssertionError');
        expect(stderr.split('\n').filter((line) => line.startsWith('::'))).toEqual([
            `::error::the check of the packed engine failed on Node ${process.version}: FLOOR names the Node this run is meant to be on`,
        ]);
    });

    it('is one marked line in a run, whatever text it holds, and the reason alone outside one', () => {
        const printed = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const reason = '\u001b[31ma\u001b[39m\r\n::warning::b%0A::warning::c';
        sayError(reason, { GITHUB_ACTIONS: 'true' });
        sayError(reason, {});
        const lines = printed.mock.calls;
        printed.mockRestore();
        expect(lines).toEqual([
            ['::error::a ::warning::b%250A::warning::c'],
            ['a ::warning::b%0A::warning::c'],
        ]);
    });

    it('is marked beside the whole error, of which no line is a command to the runner', () => {
        const printed: string[] = [];
        const keep = (line: string) => void printed.push(line);
        const log = vi.spyOn(console, 'log').mockImplementation(keep);
        const error = vi.spyOn(console, 'error').mockImplementation(keep);
        const thrown = new Error('short of the gate\n::warning::a\r::warning::b ##[error]c');
        sayStopped(thrown, { GITHUB_ACTIONS: 'true' });
        log.mockRestore();
        error.mockRestore();
        // The runner reads `::` at the start of a line, and the older `##[` anywhere in one.
        const commands = printed.flatMap((text) =>
            text.split(/\r?\n|\r/).filter((line) => /^\s*::|##\[/.test(line))
        );
        expect(commands).toEqual([
            '::error::short of the gate ::warning::a ::warning::b ## [error]c',
        ]);
        expect(printed.join('\n')).toContain('error-annotations.test.ts');
    });

    it('is marked at every exit a workflow, the release script or a check of the built demo makes, on its line or the one above', () => {
        const files = repositoryFiles(import.meta.url, (path) =>
            /^(?:\.github\/workflows\/[^/]+\.ya?ml|scripts\/github-release\.sh|apps\/storefront\/src\/bench\/(?:budget|lighthouse)\.ts)$/.test(
                path
            )
        );
        const stops = [...files].flatMap(([path, text]) => {
            const lines = text.split('\n');
            return lines.flatMap((line, at) =>
                /\bexit\s+[1-9]|\bprocess\.exit\(\s*[1-9]/.test(line)
                    ? [
                          {
                              at: `${path}:${String(at + 1)}`,
                              marked: /::error::|\bsay(?:Error|Stopped)\(/.test(
                                  `${lines[at - 1] ?? ''}${line}`
                              ),
                          },
                      ]
                    : []
            );
        });
        expect(stops.length).toBeGreaterThan(0);
        expect(stops.filter(({ marked }) => !marked).map((stop) => stop.at)).toEqual([]);
    });
});
