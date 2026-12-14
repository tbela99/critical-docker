/**
 * paths shared by the web server and the job runner, resolved from this file so they do not depend on the
 * directory the services are started from
 */
import path from 'node:path';

/**
 * the project root: the CLI (bin/critical-cli.js) runs from it and writes to output/
 */
export const projectRoot = path.resolve(import.meta.dirname, '..');

/**
 * generated files and the archive, served at /static
 */
export const outputDir = path.join(projectRoot, 'output');

/**
 * job queue and job logs
 */
export const dbFile = path.join(import.meta.dirname, 'tasks.db');
