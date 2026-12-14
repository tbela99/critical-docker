#!/usr/bin/env node
import process from 'node:process';
import {critical} from '../lib/critical/dist/index.js';
import yargs from 'yargs';
import {hideBin} from 'yargs/helpers';
import {setupLogging} from '../lib/logger.js';

setupLogging('critical-cli');

const _yargs = yargs(hideBin(process.argv))
    .usage('$0 [options+] url [url+]\nExample: $0 -d 800x600 -d 1024x768 -i https://facebook.com')
    .option('headless', {alias: 't', type: 'boolean', default: true, description: 'enable or disable headless mode'})
    .option('browser', {
        alias: 'b',
        type: 'string',
        default: 'chromium',
        choices: ['chromium', 'firefox', 'webkit', 'edge', 'chrome'],
        description: 'browser to use'
    })
    .option('screenshot', {alias: 'i', type: 'boolean', description: 'Generate screenshots'})
    .option('secure', {alias: 's', type: 'boolean', description: 'enable or disable security settings such as CSP and same origin policy'})
    .option('output', {alias: 'o', type: 'string', description: 'Output directory'})
    .option('filename', {alias: 'n', type: 'string', description: 'prefix of the generated files'})
    .option('width', {alias: 'w', type: 'number', description: 'Viewport width'})
    .option('height', {alias: 'a', type: 'number', description: 'Viewport height'})
    .option('dimensions', {alias: 'd', type: 'string', description: 'Viewport such as 800x600, repeat to add more. Overrides height/width settings'})
    .option('fonts', {alias: 'f', type: 'boolean', default: true, description: 'Generate javascript to load fonts dynamically'})
    .option('console', {alias: 'l', type: 'boolean', description: 'Show console messages from the browser'})
    .option('html', {alias: 'p', type: 'boolean', description: 'Generate an HTML page containing inlined critical css'})
    .option('stealth', {alias: 'x', type: 'boolean', default: true, description: 'Hide the headless browser from bot detection (chromium only), --no-stealth to disable'})
    .option('verbose', {alias: 'v', type: 'boolean', default: false, description: 'Enable verbose mode'})
    .help()
    .alias('help', 'h');

const options = await _yargs.parse();
const urls = options._.map(String);

for (const key of Object.keys(options)) {

    // drop single letter aliases and yargs internals, keep only camelCase option names
    if (key.length === 1 || key === '$0' || key.includes('-')) {

        delete options[key];
    }
}

if (urls.length === 0) {

    _yargs.showHelp();
    process.exit(1);
}

// always running inside a container
options.container = true;

const results = await Promise.allSettled(urls.map(url => critical({...options, url})));

let failed = false;

results.forEach((result, index) => {

    if (result.status === 'rejected') {

        failed = true;
        process.stderr.write(`${urls[index]}\n${result.reason?.stack ?? result.reason}\n`);
    }
});

process.exit(failed ? 1 : 0);
