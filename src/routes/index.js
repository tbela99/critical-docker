import express from 'express';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import shellescape from 'shell-escape';
import {db as openDb} from '../dist/db.js';
import {dbFile, outputDir} from '../paths.js';

const router = express.Router();

/* GET home page. */
router.get('/', async function (req, res, next) {
    res.render('index', {title: 'Critical path generator', description: 'Generate critical CSS', keywords: 'automate, critical, css, critical-path'});
});

// create job
// jobs are run through ./jobs.js
router.post('/', async (req, res, next) => {

    res.setHeader("Access-Control-Allow-Origin", "*");

    if (!req.body || !req.body.urls) {

        res.sendStatus(400);
        res.end();
        return;
    }

    const db = openDb(dbFile);
    const md5sum = crypto.createHash('md5');
    const cmd = {
        exe: 'node',
        args: ['./bin/critical-cli.js'].
            concat(req.body.urls.map(url => shellescape([url]))).
            concat(!req.body.screenshot ? ['--screenshot=no'] : ['--screenshot']).
            concat(!req.body.secure ? ['--secure=no'] : ['--secure']).
            concat(!req.body.fonts ? ['--fonts=no'] : ['--fonts']).
        concat(!req.body.html ? ['--html=no'] : ['--html']).
            concat((req.body.dimensions || []).map(dimension => '--dimensions=' + shellescape([dimension])))
    };

    console.log(process.cwd());
    console.log(`${cmd.exe} ${cmd.args.join(' ')}`)
    md5sum.update(`${cmd.exe} ${cmd.args.join(' ')}_${Date.now()}`);

    const key = md5sum.digest('hex');

    try {

        await fs.rm(outputDir, {recursive: true, force: true});
    } catch (error) {

        console.error({error});
    }

    try {

        await db.run(`INSERT INTO commands(
          id,
          state,
          value,
          created
        ) VALUES (?, ?, ?, ?)`,
            key, 'PENDING', JSON.stringify(cmd), Date.now()
        );
    } finally {

        db.close();
    }

    res.json({key});
});

// job progress is pushed over websockets, see ../live.js

export default router;