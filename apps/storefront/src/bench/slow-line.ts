import { createServer, request, type ServerResponse } from 'node:http';

/**
 * A slow line in front of the served build, for a measurement of what a visitor waits for.
 *
 * A browser's own slowing reaches what the page asks for and not what its worker asks for, and the
 * catalog is the worker's. So the slowing sits in front of the server, where both go through it:
 * one line that every answer shares, and a round trip before each answer starts. A connection's
 * first answer waits two more, as setting up a secure connection takes.
 */

/** Close to Lighthouse's slow phone connection, which is 1638 kilobits a second. */
export const SLOW_LINE = { kilobitsPerSecond: 1600, roundTripMs: 150 } as const;

/** What the line sends at a time, a few packets, so answers sharing it take turns. */
const PIECE_BYTES = 4 * 1460;

export interface SlowLine {
    readonly origin: string;
    stop(): void;
}

export const startSlowLine = async (target: string, port: number): Promise<SlowLine> => {
    const { hostname, port: targetPort } = new URL(target);
    /** When the line has sent everything handed to it, as Date.now(). */
    let freeAt = 0;
    const send = (response: ServerResponse, body: Buffer, from: number) => {
        if (response.destroyed) return;
        if (from >= body.length) {
            response.end();
            return;
        }
        const piece = body.subarray(from, from + PIECE_BYTES);
        freeAt = Math.max(freeAt, Date.now()) + (piece.length * 8) / SLOW_LINE.kilobitsPerSecond;
        setTimeout(() => {
            response.write(piece);
            send(response, body, from + PIECE_BYTES);
        }, freeAt - Date.now());
    };

    const connected = new WeakSet<object>();
    const server = createServer((asked, response) => {
        const trips = connected.has(asked.socket) ? 1 : 3;
        connected.add(asked.socket);
        setTimeout(() => {
            // The host is always the served build's. Only the path comes from what was asked.
            const passed = request(
                {
                    hostname,
                    port: targetPort,
                    path: asked.url,
                    method: asked.method,
                    headers: asked.headers,
                },
                (answer) => {
                    const pieces: Buffer[] = [];
                    answer.on('data', (piece: Buffer) => pieces.push(piece));
                    answer.on('end', () => {
                        const body = Buffer.concat(pieces);
                        const { 'transfer-encoding': _whole, ...headers } = answer.headers;
                        response.writeHead(answer.statusCode ?? 502, {
                            ...headers,
                            'content-length': body.length,
                        });
                        send(response, body, 0);
                    });
                }
            );
            passed.on('error', () => response.destroy());
            asked.pipe(passed);
        }, SLOW_LINE.roundTripMs * trips);
    });
    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, 'localhost', resolve);
    });
    return {
        origin: `http://localhost:${port}`,
        stop: () => {
            server.closeAllConnections();
            server.close();
        },
    };
};
