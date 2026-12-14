cd "$(dirname "$0")/src" || exit 1
node jobs.js &
echo 'starting web server ...'
node ./bin/www