/*
 * Reads a workflow's text for the tests over it: its jobs, their steps and the shell a step runs.
 */

/** Each job in a workflow, by its id, with the lines that belong to it. */
export const jobsOf = (text: string): Map<string, string> => {
    const start = /^jobs:[ \t]*(?:#.*)?\r?\n/m.exec(text);
    if (!start) throw new Error('a workflow without a jobs: line, which this test cannot read');
    const body = text.slice(start.index + start[0].length).replace(/\r\n/g, '\n');
    const jobs = new Map<string, string>();
    for (const match of body.matchAll(/^ {4}([a-z][\w-]*):\n((?:(?: {8}.*| *#.*|)\n)*)/gm)) {
        jobs.set(match[1] ?? '', match[2] ?? '');
    }
    return jobs;
};

/** One step of a workflow: how far its dash is indented, and its lines. */
export interface Step {
    readonly indent: string;
    readonly text: string;
}

/**
 * A workflow's steps, each with its lines, read without comments or Windows line ends. A comment
 * after a value is dropped as well as a line of one, so a step that mentions a flag in a comment
 * is not taken for using it.
 */
export const stepsOf = (text: string): Step[] =>
    [
        ...`${text}\n`
            .replace(/\r\n/g, '\n')
            .replace(/^[ \t]*#.*\n/gm, '')
            .replace(/[ \t]+#[ \t].*$/gm, '')
            .matchAll(/^( *)- .*\n(?:\1 {2}.*\n|[ \t]*\n)*/gm),
    ].map(([step = '', indent = '']) => ({ indent, text: step }));

/**
 * The shell a step runs, read from its `run: |` block with the block's own indent taken off, so a
 * test can run it as GitHub would.
 */
export const runOf = (step: string): string => {
    const lines = step.split('\n');
    const at = lines.findIndex((line) => /^\s+run: \|\s*$/.test(line));
    if (at < 0) return '';
    const block = lines.slice(at + 1);
    const kept = block.filter((line) => line.trim() !== '');
    const indent = Math.min(...kept.map((line) => line.length - line.trimStart().length));
    return block
        .map((line) => line.slice(indent))
        .join('\n')
        .trimEnd();
};
