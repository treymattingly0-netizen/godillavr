#!/usr/bin/env bash
# Starts a local web server (port 8123) and PeerJS server (port 9000), runs every test, stops both.
# Exits with an error if anything fails. Run just some tests with:  bash tests/run-all.sh comptest nettest
set -u
cd "$(dirname "$0")"
python3 ../tools/stamp.py --check || exit 1
[ -d node_modules ] || npm install --silent || exit 1
for port in 8123 9000; do
  if (exec 3<>/dev/tcp/127.0.0.1/$port) 2>/dev/null; then echo "Port $port is already in use: stop whatever is using it first."; exit 1; fi
done
python3 -m http.server 8123 --bind 127.0.0.1 --directory .. >/dev/null 2>&1 & WEB=$!
node peer-server.js >/dev/null 2>&1 & PEER=$!
trap 'kill $WEB $PEER 2>/dev/null' EXIT
for port in 8123 9000; do
  for _ in $(seq 50); do (exec 3<>/dev/tcp/127.0.0.1/$port) 2>/dev/null && break; sleep 0.2; done
done

mkdir -p out
status=0
# Each group runs at the same time; more at once would overload the computer. GitHub's machines are
# slower, so there (CI is set) it's one test at a time.
run() {
  local names=("$@") pids=() i
  SECONDS=0
  for t in "${names[@]}"; do timeout 420 node "$t.js" > "out/$t.log" 2>&1 & pids+=($!); done
  for i in "${!names[@]}"; do
    local ok=passed
    wait "${pids[$i]}" || { ok=FAILED; status=1; }
    echo "=== ${names[$i]}: $ok (${SECONDS}s) ==="; cat "out/${names[$i]}.log"
  done
}
if [ $# -gt 0 ]; then run "$@"; elif [ -n "${CI:-}" ]; then for t in mpfull comptest domaintest nettest vrsmoke captest purpletest npctest kingtest herotest carvetest voicetest saiyantest goretest clashtest simiantest ninjatest standtest cardtest arsenaltest arsenaltest2 arsenaltest3 mirrortest outfittest twisttest holdtest holdtest2 goretest2; do run "$t"; done
else run mpfull comptest domaintest; run nettest vrsmoke; run captest; run purpletest npctest; run kingtest herotest carvetest; run voicetest saiyantest ninjatest; run goretest clashtest simiantest; run standtest cardtest; run arsenaltest arsenaltest2 arsenaltest3; run mirrortest outfittest twisttest; run holdtest holdtest2 goretest2; fi
[ $status = 0 ] && echo "ALL TESTS PASSED" || echo "SOME TESTS FAILED"
exit $status
