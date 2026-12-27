import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { runStep } from './run-step.js';

/*
 * GitHub shows a failed step on the run's page as an exit code alone, unless a line it prints is
 * marked as an error. The checks the release and the package job make of their own each run here on
 * a failing input, and mark their reason in a line of its own. The release script's own test holds
 * its line.
 */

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

    it('names a tag that belongs to no package', () => {
        const given = { files: agreeing, env: { TAG: 'other-v1.2.3' }, before: onMain };
        expect(runStep('release', 'agree', agree, given)).toEqual({
            status: 1,
            commands: [
                '::error::other-v1.2.3 names no package this workflow releases, only engine and storefront',
            ],
        });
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
            { 'package/::warning::a\nb.tgz': '' },
            'a'.repeat(64),
            'the packed engine is not 1.2.3, the artifact holds: ::warning::a b.tgz',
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

    it('names an engines field the oldest Node cannot be read from', () => {
        expect(
            runStep('ci', 'floor', 'Find the oldest supported Node', {
                files: {
                    'packages/engine/package.json': '{"engines":{"node":"22 || 24"}}',
                    [FLOOR]: readFileSync(join(import.meta.dirname, '..', FLOOR), 'utf8'),
                },
            })
        ).toEqual({
            status: 1,
            commands: ['::error::engines.node is not a range the oldest Node check can read'],
        });
    });
});
