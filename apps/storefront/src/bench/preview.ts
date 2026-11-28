import { type ChildProcess, spawn } from 'node:child_process';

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

/** The workspace's own Vite, never fetched, on one line so the install check reads it whole. */
const PREVIEW = ['npx', '--no-install', 'vite', 'preview', '--strictPort'] as const;

export const startPreview = async (port: number): Promise<Preview> => {
    const origin = `http://localhost:${port}`;
    const [command, ...args] = PREVIEW;
    const child: ChildProcess = spawn(command, [...args, '--port', String(port)], {
        cwd: 'apps/storefront',
        stdio: ['ignore', 'ignore', 'inherit'],
    });
    for (let waited = 0; !(await answers(origin)); waited += 1) {
        if (child.exitCode !== null || waited > 100) {
            throw new Error(`the preview did not answer at ${origin}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    return { origin, stop: () => void child.kill() };
};
