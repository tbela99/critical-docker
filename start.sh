#!/bin/sh
cd "$(dirname "$0")/src" || exit 1

node jobs.js &
jobs=$!

echo 'starting web server ...'
node ./bin/www &
www=$!

# the job runner stops with the web server: a runner left behind keeps taking jobs from tasks.db.
# both run in the background so the signals (Ctrl-C, docker stop) are handled while waiting
trap 'kill $jobs $www 2>/dev/null' INT TERM
trap 'kill $jobs 2>/dev/null' EXIT

wait $www
