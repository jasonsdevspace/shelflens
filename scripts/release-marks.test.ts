import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { runStep } from './run-step.js';
import { jobsOf } from './workflow-text.js';

/*
 * How a release is marked: the tag it is staged under on npm, and the flags its release on GitHub
 * is created with. Each case starts from the tag that is pushed. The step that checks the tag runs
 * first, and what it says about the version reaches the later steps the way the workflow passes it.
 * npm and gh are stand-ins on the PATH that only print what they were asked for.
 */

const root = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');
const jobs = jobsOf(read('.github/workflows/release.yml'));

/** The values a job sets from an expression, its outputs or its environment, by name. */
const expressionsOf = (job: string) =>
    [...(jobs.get(job) ?? '').matchAll(/^ {12}(\w+): \$\{\{ (\S+) \}\}$/gm)].map(
        ([, name = '', expression = '']) => [name, expression] as const
    );

/** A job's values, with a name the workflow never set left empty, as GitHub leaves it. */
const valuesOf = (job: string, known: Readonly<Record<string, string>>) =>
    Object.fromEntries(
        expressionsOf(job).map(([name, expression]) => [name, known[expression] ?? ''])
    );

// Nothing is on npm or GitHub yet, so a view fails. Anything else prints an argument to a line.
const standIn = `#!/usr/bin/env bash
case "$*" in view*|"release view"*) exit 1 ;; esac
printf '::ran::%s\\n' "$@"
`;

const DIRS = { engine: 'packages/engine', storefront: 'apps/storefront' };

/** Runs a step of the job for a pushed tag, and gives the arguments npm or gh was run with. */
const ranFor = (
    pkg: keyof typeof DIRS,
    version: string,
    job: string,
    step: string,
    env: Readonly<Record<string, string>> = {}
) => {
    const tag = `${pkg}-v${version}`;
    const files = {
        [`${DIRS[pkg]}/package.json`]: JSON.stringify({ name: 'the-package', version }),
        [`${DIRS[pkg]}/CHANGELOG.md`]: `# Changelog\n\n## ${version}\n\n- **New.** An entry.\n`,
        [`package/jasonsdevspace-shelflens-${version}.tgz`]: 'proved',
        'scripts/github-release.sh': read('scripts/github-release.sh'),
        'scripts/unwrap-notes.awk': read('scripts/unwrap-notes.awk'),
        'bin/npm': standIn,
        'bin/gh': standIn,
    };
    const checked = runStep('release', 'agree', 'Check tag, version, changelog and branch', {
        files,
        env: { TAG: tag },
        before: `git() { return 0; }; trap 'sed "s/^/::output::/" "$GITHUB_OUTPUT"' EXIT`,
    });
    expect(checked.status).toBe(0);
    const said = Object.fromEntries(
        checked.commands.map((line) => {
            const [name = '', value = ''] = line.replace('::output::', '').split('=');
            return [`steps.version.outputs.${name}`, value];
        })
    );
    const outputs = Object.fromEntries(
        Object.entries(valuesOf('agree', said)).map(([name, value]) => [
            `needs.agree.outputs.${name}`,
            value,
        ])
    );
    const { status, commands } = runStep('release', job, step, {
        files,
        env: { ...valuesOf(job, { ...outputs, 'github.ref_name': tag }), ...env },
        before: 'chmod +x bin/* scripts/github-release.sh; PATH="$PWD/bin:$PATH"',
    });
    expect(status).toBe(0);
    return commands.map((line) => line.replace('::ran::', ''));
};

describe('the marks a release is given', () => {
    it.each([
        ['1.2.3', 'latest'],
        ['1.2.3-rc.1', 'next'],
        ['1.2.3-0', 'next'],
    ])('stage engine %s on npm under %s', (version, tag) => {
        const args = ranFor(
            'engine',
            version,
            'publish',
            'Stage the version on npm with provenance',
            { SHA256: createHash('sha256').update('proved').digest('hex') }
        );
        expect(args.slice(0, 2)).toEqual(['stage', 'publish']);
        expect(args.slice(args.indexOf('--tag'))).toEqual(['--tag', tag]);
    });

    it.each([
        ['engine', '1.2.3', 'engine-release', []],
        ['engine', '1.2.3-rc.1', 'engine-release', ['--prerelease']],
        ['storefront', '1.2.3', 'storefront', ['--latest=false']],
        ['storefront', '1.2.3-rc.1', 'storefront', ['--latest=false', '--prerelease']],
    ] as const)('release %s %s on GitHub from %s with the flags %j', (pkg, version, job, flags) => {
        expect(ranFor(pkg, version, job, 'Create the GitHub release')).toEqual([
            'release',
            'create',
            `${pkg}-v${version}`,
            '--title',
            `ShelfLens ${pkg} ${version}`,
            '--notes-file',
            'notes.md',
            ...flags,
        ]);
    });
});
