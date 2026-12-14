import { DatabaseSync } from 'node:sqlite';

/**
 * Small wrapper around node:sqlite, shared by the web server and the job runner.
 *
 * - the calls are synchronous: they return the result directly (awaiting them is harmless)
 * - the parameters are passed as arguments, or as one array: db.run(sql, a, b) or db.run(sql, [a, b])
 * - the web server and the job runner open the same file: a write waits up to `timeout` ms for the other
 *   process to release its lock instead of failing with "database is locked"
 *
 * import {db as openDb} from './dist/db.js';
 * const db = openDb('./storage/database.db');
 * const row = db.get(sql, ...params);
 *
 * @param {string} file
 * @param {{timeout?: number}=} options
 * @return {{run: function(string, ...*): {changes: number|bigint, lastInsertRowid: number|bigint}, get: function(string, ...*): (Object|undefined), all: function(string, ...*): Object[], close: function(): void}}
 */
function db(file, {timeout = 5000} = {}) {

    const database = new DatabaseSync(file, {timeout});

    const params = (args) => args.length == 1 && Array.isArray(args[0]) ? args[0] : args;

    return {

        run: (sql, ...args) => database.prepare(sql).run(...params(args)),
        get: (sql, ...args) => database.prepare(sql).get(...params(args)),
        all: (sql, ...args) => database.prepare(sql).all(...params(args)),
        close: () => database.isOpen && database.close()
    };
}

export { db };
