/**
 * run jobs
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import Convert from 'ansi-to-html';
import {db as openDb} from './dist/db.js';
import {setupLogging} from '../lib/logger.js';
import {dbFile, outputDir, projectRoot} from './paths.js';

process.chdir(import.meta.dirname);
setupLogging('jobs');

const archiveName = 'archive.tar.gz';

/**
 * converts the colored output of a job into html for the page
 * - fg/bg: the colors of the output panel (bootstrap .form-control): the "default color" codes are rendered with them
 *   instead of the white text of ansi-to-html
 * - escapeXML: the output contains the console messages of the processed page (--console): never inject them as html
 * - stream: one converter per job keeps the color state across the chunks of the output
 */
const createConverter = () => new Convert({fg: '#212529', bg: '#fff', escapeXML: true, stream: true});

const db = openDb(dbFile);

/**
 * create the database
 */
(async () => {

    await db.run(`CREATE TABLE IF NOT EXISTS commands(

      id VARCHAR NOT NULL PRIMARY KEY,
      state VARCHAR  not null check (state in ('PENDING', 'STARTED', 'FINISH')),
      status_code INTEGER,
      value VARCHAR NOT NULL,
      created VARCHAR NOT NULL,
      started VARCHAR NULL
) `);

    await db.run(`CREATE TABLE IF NOT EXISTS logs(

      id VARCHAR NOT NULL PRIMARY KEY,
      task VARCHAR NOT NULL,
      state INTEGER  not null check (state in (0, 1)),
      message VARCHAR NOT NULL,
      created VARCHAR NOT NULL
) `);
})();

/**
 * log job progress
 * @param {string} key
 * @param {string} task
 * @return {Promise<void>}
 */
async function log(key, task) {

    const md5sum = crypto.createHash('md5');

    md5sum.update(`${key}.${task}.${crypto
        .randomBytes(16).toString('hex')}`);

    await db.run(`INSERT INTO logs (

              id,
              task,
              state,
              message,
              created
        ) VALUES(?, ?, ?, ?, ?)`,
        md5sum.digest('hex'), key, 0, task, Date.now());
}

/**
 * cron
 */
setInterval(async function () {

    const row = await db.get("SELECT id, value FROM commands WHERE state = 'PENDING' LIMIT 1");

    if (!row) {

        return
    }

    const cmd = JSON.parse(row.value);

    await db.run(`UPDATE commands SET state = ?, started = ? WHERE id = ?`,
        'STARTED', Date.now(), row.id);

    console.log(`Job received [${row.id}]: ${cmd.exe} ${cmd.args.join(' ')}`)

    const childProcess = spawn(cmd.exe, cmd.args, {
        // the output is a pipe, not a terminal: force the colors (node:util styleText) so ansi-to-html can turn
        // them into colored html for the page. the log files strip them
        env: {...process.env, FORCE_COLOR: '1'},
        cwd: projectRoot
    });

    const convert = createConverter();

    childProcess.stdout.on('data', (data) => {

        console.log(`[Out][${row.id}]: ${data.toString()}`)
        log(row.id, convert.toHtml(data.toString()).replace(/\n/g, '<br>'));
    });

    childProcess.stderr.on('data', (data) => {

        console.log(`[Err][${row.id}]: ${data.toString()}`)
        log(row.id, convert.toHtml(data.toString()).replace(/\n/g, '<br>'));
    });

    childProcess.on('error', (error) => {

        console.error(`[Err][${row.id}]: failed to start ${cmd.exe}`, error);
    });

    childProcess.on('close', async (code) => {

        console.log(`Job [${row.id}]: command exited with code ${code}`);

        try {

            await createArchive();
            console.log(`Job [${row.id}]: archive created at ${path.join(outputDir, archiveName)}`);
        } catch (error) {

            console.error(`Job [${row.id}]: archive failed: ${error.message}`);
            log(row.id, convert.toHtml(`archive failed: ${error.message}`));
        }

        // mark the job finished only once the archive exists, so the download link works
        await db.run(`UPDATE commands SET state = ?, status_code = ? WHERE id = ?`,
            'FINISH', code, row.id);

        console.log(`Job [${row.id}]: ended`);
    });

}, 1500);

/**
 * pack the output directory into output/archive.tar.gz
 * the archive is written next to the output directory first, so it does not include itself
 * @return {Promise<void>}
 */
async function createArchive() {

    const archive = path.join(outputDir, archiveName);
    const tmp = `${outputDir}.${process.pid}.tar.gz`;

    await fs.rm(archive, {force: true});
    await fs.access(outputDir);

    await new Promise((resolve, reject) => {

        const tar = spawn('tar', ['-czf', tmp, '-C', outputDir, '.']);
        let stderr = '';

        tar.stderr.on('data', data => stderr += data.toString());
        tar.on('error', reject);
        tar.on('close', code => code === 0 ? resolve() : reject(new Error(`tar exited with code ${code}: ${stderr.trim()}`)));
    }).catch(async (error) => {

        await fs.rm(tmp, {force: true});
        throw error;
    });

    await fs.rename(tmp, archive);
}
