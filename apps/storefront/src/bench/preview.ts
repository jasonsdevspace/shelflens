import { type ChildProcess, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * The production build, served the way the demo is served, for a
 * measurement or an audit to visit. Ready when it answers.
 */

export interface Preview {
    readonly origin: string;
    stop(): void;
}

const answers = async (origin: string): Promise<boolean> => {
    try {
        return (await fetch(origin)).ok;
    } catch {
        return false;
    }
};

/** The workspace's own Vite, run by Node itself, so nothing is fetched to serve the build. */
const VITE = join(
    dirname(createRequire(import.meta.url).resolve('vite/package.json')),
    'bin/vite.js'
);

export const startPreview = async (port: number): Promise<Preview> => {
    const origin = `http://localhost:${port}`;
    const child: ChildProcess = spawn(
        process.execPath,
        [VITE, 'preview', '--port', String(port), '--strictPort'],
        { cwd: 'apps/storefront', stdio: ['ignore', 'ignore', 'inherit'] }
    );
    for (let waited = 0; !(await answers(origin)); waited += 1) {
        if (child.exitCode !== null || waited > 100) {
            throw new Error(`the preview did not answer at ${origin}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return { origin, stop: () => void child.kill() };
};
