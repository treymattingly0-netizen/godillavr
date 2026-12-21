#!/usr/bin/env bash
# Starts a local web server (port 8123) and PeerJS server (port 9000), runs every test, stops both.
set -u
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --silent
python3 -m http.server 8123 --bind 127.0.0.1 --directory .. >/dev/null 2>&1 & WEB=$!
node peer-server.js >/dev/null 2>&1 & PEER=$!
trap 'kill $WEB $PEER 2>/dev/null' EXIT
sleep 2
status=0
for t in mpfull comptest vrsmoke captest; do
  echo "=== $t ==="
  timeout 300 node "$t.js" | tail -n 25 || status=1
done
exit $status
