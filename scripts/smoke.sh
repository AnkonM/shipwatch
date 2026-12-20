#!/usr/bin/env bash
# End-to-end check of the shipped stack: image, compose wiring, key CLI, the documented CI snippet
# and the read API. Runs in its own compose project so `down -v` can never touch a dev database.
set -euo pipefail

cd "$(dirname "$0")/.."
export SMOKE_PORT="${SMOKE_PORT:-18080}"
compose=(docker compose -p shipwatch-smoke -f docker-compose.yml -f scripts/smoke.compose.yml)

overview=$(mktemp)

cleanup() {
  status=$?
  rm -f "$overview"
  if [ "$status" -ne 0 ]; then "${compose[@]}" logs --no-color --tail 80 || true; fi
  "${compose[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  exit "$status"
}
trap cleanup EXIT

"${compose[@]}" up -d --build --wait --wait-timeout 180

# The key CLI runs inside the container, as an operator would; the output is its only copy.
created=$("${compose[@]}" exec -T app node server/dist/cli/keyCreate.js --label smoke)
SHIPWATCH_API_KEY=$(grep -Eo 'sw_[A-Za-z0-9_-]{43}' <<<"$created" | head -n1)
[ -n "$SHIPWATCH_API_KEY" ] || { echo "smoke: no key in the CLI output" >&2; exit 1; }
export SHIPWATCH_API_KEY
export SHIPWATCH_URL="http://localhost:${SMOKE_PORT}"
export SERVICE=smoke-app REPO=smoke/app GITHUB_RUN_ID=smoke
# One commit in both environments: the overview then has nothing to ask GitHub about.
export SHA=0123456789abcdef0123456789abcdef01234567

for environment in dev staging; do
  ENVIRONMENT=$environment bash scripts/report-deploy.sh
  echo
done

status=$(curl -sS -o "$overview" -w '%{http_code}' "$SHIPWATCH_URL/api/v1/overview")
[ "$status" -lt 500 ] || { echo "smoke: overview answered $status" >&2; exit 1; }
jq -e '
  (.services | length) == 1
  and ([.services[0].cells[] | select(.live != null)] | length) == 2
' "$overview" >/dev/null || {
  echo "smoke: expected one service with two live cells, got:" >&2
  cat "$overview" >&2
  exit 1
}
echo "smoke: ok"
