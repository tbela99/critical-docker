/**
 * File logging shared by every service (web server, job runner, CLI).
 *
 * Everything written to stdout and stderr, including console.*, the debug module
 * and output from libraries, is also appended to <LOG_DIR>/<service>.log with
 * a timestamp and stream name on each line. ANSI colour codes are stripped.
 *
 * LOG_DIR defaults to the logs/ folder at the project root.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {inspect} from 'node:util';

const ansi = /\x1b\[[0-9;?]*[ -\/]*[@-~]/g;

/**
 * @param {string} service log file name, without extension
 * @return {{file: string}}
 */
export function setupLogging(service) {

    const dir = path.resolve(process.env.LOG_DIR || path.join(import.meta.dirname, '..', 'logs'));

    fs.mkdirSync(dir, {recursive: true});

    const file = path.join(dir, `${service}.log`);
    const fd = fs.openSync(file, 'a');

    for (const name of ['stdout', 'stderr']) {

        const stream = process[name];
        const write = stream.write.bind(stream);

        // the terminal or the pipe of the stream may go away (closed terminal: EIO, parent process gone: EPIPE).
        // the service keeps running and logging to the file instead of crashing on its next console.log
        stream.on('error', () => {});
        let atLineStart = true;

        stream.write = function (chunk, encoding, cb) {

            try {

                const text = (typeof chunk == 'string' ? chunk : Buffer.from(chunk).toString()).replace(ansi, '');

                if (text.length > 0) {

                    const prefix = `${new Date().toISOString()} [${process.pid}] [${name}] `;
                    const lines = text.split('\n');
                    const last = lines.pop();
                    let out = '';

                    for (const line of lines) {

                        out += (atLineStart ? prefix : '') + line + '\n';
                        atLineStart = true;
                    }

                    if (last.length > 0) {

                        out += (atLineStart ? prefix : '') + last;
                        atLineStart = false;
                    }

                    fs.writeSync(fd, out);
                }
            } catch {

                // never let logging break the service
            }

            return write(chunk, encoding, cb);
        };
    }

    process.on('uncaughtException', (error, origin) => {

        console.error(`[${origin}]`, inspect(error));
        process.exit(1);
    });

    process.on('unhandledRejection', (reason) => {

        console.error('[unhandledRejection]', inspect(reason));
    });

    console.log(`[${service}] logging to ${file}`);

    return {file};
}
