/**
 * live job progress over websockets
 *
 * the browser connects to /ws and sends {key} (the job id returned by POST /).
 * the job runner (jobs.js) is a separate process that writes the progress to the database, so the database
 * file is watched: when it changes, the new log lines of every subscribed job are pushed to its sockets.
 *
 * messages sent to the browser:
 * - {message: string[]}: new log lines (html)
 * - {complete: 1, code: number}: the job finished, the socket is then closed
 * - {error: string}: the request was invalid, the socket is then closed
 */
import fs from 'node:fs';
import path from 'node:path';
import {WebSocketServer} from 'ws';
import {db as openDb} from './dist/db.js';
import {dbFile} from './paths.js';

// the watcher may miss changes on some file systems (network or virtual mounts): check again at this interval
// while jobs are followed
const fallbackInterval = 5000;

/**
 * @param {import('node:http').Server} server
 */
export function attachLive(server) {

    const wss = new WebSocketServer({server, path: '/ws'});

    // ws re-emits the errors of the http server (EADDRINUSE, ...): they are reported by its own 'error' handler
    // (bin/www onError), without this listener they are thrown before it runs
    wss.on('error', () => {});
    const db = openDb(dbFile);

    /** @type {Map<string, Set<import('ws').WebSocket>>} */
    const subscribers = new Map();

    let running = false;
    let again = false;
    let debounce = null;
    let fallback = null;

    function send(socket, data) {

        if (socket.readyState === socket.OPEN) {

            socket.send(JSON.stringify(data));
        }
    }

    function unsubscribe(key, socket) {

        const sockets = subscribers.get(key);

        if (sockets) {

            sockets.delete(socket);

            if (sockets.size === 0) {

                subscribers.delete(key);
            }
        }

        if (subscribers.size === 0 && fallback) {

            clearInterval(fallback);
            fallback = null;
        }
    }

    /**
     * push the pending progress of every subscribed job
     */
    async function pump() {

        if (running) {

            again = true;
            return;
        }

        running = true;

        try {

            do {

                again = false;

                for (const [key, sockets] of subscribers) {

                    const records = await db.all(`SELECT id, message FROM logs WHERE state = 0 AND task = ? ORDER BY created`, key);

                    if (records.length > 0) {

                        await db.run(`UPDATE logs SET state = 1 WHERE id IN (${records.map(() => '?')})`, records.map(record => record.id));

                        for (const socket of sockets) {

                            send(socket, {message: records.map(record => record.message)});
                        }
                    }

                    const command = await db.get(`SELECT state, status_code FROM commands WHERE id = ?`, key);

                    if (command == null || command.state == 'FINISH') {

                        for (const socket of sockets) {

                            send(socket, command == null ? {error: 'unknown job'} : {complete: 1, code: command.status_code});
                            socket.close();
                        }

                        subscribers.delete(key);
                    }
                }
            } while (again);

            if (subscribers.size === 0 && fallback) {

                clearInterval(fallback);
                fallback = null;
            }
        } catch (error) {

            console.error('[live] failed to read the job progress', error);
        } finally {

            running = false;
        }
    }

    // sqlite writes the database file (and its journal) on every commit
    const watcher = fs.watch(path.dirname(dbFile), (event, filename) => {

        if (subscribers.size > 0 && filename != null && filename.startsWith(path.basename(dbFile))) {

            clearTimeout(debounce);
            debounce = setTimeout(pump, 50);
        }
    });

    wss.on('connection', (socket) => {

        let key = null;

        socket.on('message', (data) => {

            try {

                key = String(JSON.parse(data.toString()).key ?? '');
            } catch {

                key = '';
            }

            if (key === '') {

                send(socket, {error: 'invalid request: send {"key": "<job id>"}'});
                socket.close();
                return;
            }

            if (!subscribers.has(key)) {

                subscribers.set(key, new Set());
            }

            subscribers.get(key).add(socket);

            fallback ??= setInterval(pump, fallbackInterval);

            // the job may have progressed, or finished, before the socket was opened
            pump();
        });

        socket.on('close', () => key && unsubscribe(key, socket));
        socket.on('error', (error) => console.error('[live] socket error', error));
    });

    server.on('close', () => {

        watcher.close();
        clearInterval(fallback);
        db.close();
    });

    return wss;
}
