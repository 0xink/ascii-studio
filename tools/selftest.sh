#!/usr/bin/env bash
# Headless smoke test: serves the app, opens it in headless Firefox with ?selftest, collects
# PNG snapshots and log.json (plus exports when the query has exports=1) into $1 (default: a temp dir).
#   tools/selftest.sh [outdir] [query]     e.g. tools/selftest.sh /tmp/st "clip=testsrc2.mp4&exports=1"
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=${1:-$(mktemp -d)}; QUERY=${2:-clip=testsrc2.mp4}
PORT=${PORT:-8765}
mkdir -p "$OUT"; rm -f "$OUT"/done
PROFILE=$(mktemp -d)
cat > "$PROFILE/user.js" <<'P'
user_pref("media.autoplay.default", 0);
user_pref("webgl.force-enabled", true);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("datareporting.policy.dataSubmissionEnabled", false);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
P
SELFTEST_DIR="$OUT" python3 tools/serve.py "$PORT" >"$OUT/server.log" 2>&1 & SRV=$!
trap 'kill $SRV $FF 2>/dev/null; rm -rf "$PROFILE"' EXIT
sleep 0.5
firefox --headless --no-remote --profile "$PROFILE" --window-size 1600,1000 "http://127.0.0.1:$PORT/?selftest&$QUERY" >"$OUT/firefox.log" 2>&1 & FF=$!
for _ in $(seq 1 ${TIMEOUT:-240}); do [[ -f "$OUT/done" ]] && break; sleep 1; done
[[ -f "$OUT/done" ]] || { echo "TIMEOUT — see $OUT/firefox.log"; exit 1; }
echo "results in $OUT"
python3 -c "import json,sys; d=json.load(open('$OUT/log.json')); print('ok' if d['ok'] else 'FAILED'); [print(' ERR', e[:400]) for e in d['errors']]; [print(' ', c) for c in d['cases'] if c['name'].startswith(('export','preset-W'))]"
