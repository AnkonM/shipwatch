#!/usr/bin/env bash
set -euo pipefail
: "${SHIPWATCH_URL:?}" "${SHIPWATCH_API_KEY:?}" "${SERVICE:?}" "${REPO:?}" "${ENVIRONMENT:?}" "${SHA:?}"
STATUS="${STATUS:-success}"
# Fixed once, so retries of this invocation derive the same idempotency key on the server.
DEPLOYED_AT="${DEPLOYED_AT:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
# With a run ID, service + environment keep one run's deploys distinct; without one, the server derives the key.
KEY="${IDEMPOTENCY_KEY:-${GITHUB_RUN_ID:+${GITHUB_RUN_ID}-${SERVICE}-${ENVIRONMENT}}}"
payload=$(jq -n --arg service "$SERVICE" --arg repo "$REPO" --arg environment "$ENVIRONMENT" \
  --arg sha "$SHA" --arg status "$STATUS" --arg at "$DEPLOYED_AT" --arg key "$KEY" \
  --arg by "${DEPLOYED_BY:-${GITHUB_ACTOR:-unknown}}" \
  '{service:$service,repo:$repo,environment:$environment,sha:$sha,status:$status,deployedAt:$at,deployedBy:$by}
   + (if $key == "" then {} else {idempotencyKey:$key} end)')
# --retry covers timeouts, 429 and 5xx only; the idempotency key makes a repeated POST safe.
curl --fail-with-body -sS --retry 3 -X POST "$SHIPWATCH_URL/api/v1/deployments" \
  -H "content-type: application/json" -H "x-api-key: $SHIPWATCH_API_KEY" -d "$payload"
