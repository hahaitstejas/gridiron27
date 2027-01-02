#!/bin/bash
# Every check before a push, in 10-15 minutes (4 cores; run it in the background): vitest (3 parts), random-input games, the human bots, the browser smoke test, the phone menu walk, every phone control by touch.
# bash tools/gates.sh [folder for the logs]   exit 0 = all passed. Don't edit files in this checkout while it runs (use a second git worktree).
cd "$(dirname "$0")/.." || exit 1
O=${1:-/tmp/g27-gates}; mkdir -p "$O"; bad=0
for i in 1 2 3; do npx vitest run --shard=$i/3 >"$O/v$i" 2>&1 & P[$i]=$!; done
npm run -s fuzz >"$O/fuzz" 2>&1 & P[4]=$!
for i in 1 2 3 4; do wait "${P[$i]}" || { bad=1; echo "FAILED: part $i (1-3 vitest, 4 fuzz)"; }; done
npm run -s bot >"$O/bot" 2>&1 & B=$!
node_modules/.bin/vite --port 5175 --strictPort --host 127.0.0.1 >/dev/null 2>&1 & V=$!
sleep 4
timeout 900 node tools/smoke.mjs http://127.0.0.1:5175/ "$O/smoke-shots" >"$O/smoke" 2>&1 || { bad=1; echo "FAILED: smoke"; }
timeout 900 node tools/menuwalk.mjs http://127.0.0.1:5175/ >"$O/menus" 2>&1 || { bad=1; echo "FAILED: phone menu walk"; }
timeout 1500 node tools/touchcheck.mjs http://127.0.0.1:5175/ >"$O/touch" 2>&1 || { bad=1; echo "FAILED: phone controls"; tail -20 "$O/touch"; }
kill $V; wait $B || { bad=1; echo "FAILED: bot"; }
grep -h "Tests \|FAIL\|AssertionError" "$O"/v?; tail -28 "$O/bot" | cut -c1-140
[ $bad = 0 ] && echo "ALL PASSED"
exit $bad
