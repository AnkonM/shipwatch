# 06 — DevOps and repository practice

Principle: every piece here earns its place. Nothing is added "for show"; each item answers a risk.

## Local development
- Node: pinned in `.nvmrc` (22 LTS) and `engines`. `npm ci` for installs.
- Mongo for dev: `docker compose up -d mongo`; then `npm run dev`.
- Config: `.env.example` documents every variable (see docs/02). Real `.env` is gitignored.

## Dockerfile (multi-stage, single image serves API + built UI)
```dockerfile
# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build            # builds shared → server → client

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN npm ci --omit=dev --workspace server --workspace shared --include-workspace-root=false
COPY --from=build /app/shared/dist shared/dist
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8080/api/v1/health || exit 1
CMD ["node", "server/dist/main.js"]
```
Checklist: `.dockerignore` (node_modules, .git, coverage, reports, .env) · non-root `USER` · no secrets in layers · base image tag pinned (digest preferred) · image builds in CI. (Adjust workspace flags to what actually works with the final package layout; verify by building.)

## docker-compose.yml
Two services: `mongo` (named volume, healthcheck `mongosh --eval "db.runCommand({ping:1})"`) and `app` (`depends_on: mongo: condition: service_healthy`, env `MONGO_URL=mongodb://mongo:27017/shipwatch`, port 8080). `docker compose up --build` → UI at http://localhost:8080.

## CI — `.github/workflows/ci.yml`
Skeleton (agents: resolve each `<SHA>` to the real **commit** SHA of the stated release and verify it; never guess or copy from memory):
```yaml
name: ci
on:
  push: { branches: [main] }
  pull_request:
permissions:
  contents: read
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    services:
      mongo:
        image: mongo:8.0
        ports: ["27017:27017"]
        options: >-
          --health-cmd "mongosh --quiet --eval 'db.runCommand({ping:1})'"
          --health-interval 5s --health-timeout 5s --health-retries 10
    env:
      MONGO_URL: mongodb://localhost:27017/shipwatch_test
    steps:
      - uses: actions/checkout@<SHA> # vX.Y.Z
        with: { fetch-depth: 0, persist-credentials: false }
      - uses: actions/setup-node@<SHA> # vX.Y.Z
        with: { node-version-file: .nvmrc, cache: npm }
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - if: github.event_name == 'pull_request'
        run: bash scripts/check-commits.sh "origin/${{ github.base_ref }}"
      - run: npm run test:coverage
      - run: npm audit --omit=dev --audit-level=high
      - uses: actions/upload-artifact@<SHA> # vX.Y.Z
        with: { name: coverage, path: "**/coverage/lcov.info", if-no-files-found: ignore }
  docker:
    needs: verify
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@<SHA> # vX.Y.Z
        with: { persist-credentials: false }
      - run: docker build -t shipwatch:ci .
      - run: npm ci --ignore-scripts   # only needed if smoke uses repo tooling; otherwise drop
      - run: npm run smoke
```
Security posture of the workflow (the project's own theme — practise it):
- `permissions: contents: read` at top; widen per-job only if required.
- Third-party actions **pinned to full commit SHAs** with a version comment; Dependabot updates them.
- Never use `pull_request_target`; no secrets needed for CI.
- `persist-credentials: false` on checkout. Timeouts on every job. Concurrency cancels stale runs.
- Optional extras if time allows (not required): `hadolint` on the Dockerfile; a CI badge in the README.

## Dependabot — `.github/dependabot.yml`
Weekly, grouped to keep noise low: npm (minor+patch grouped, majors separate), github-actions, docker. Security updates still arrive immediately and ungrouped. (See `.github/dependabot.yml`.)

## Git workflow
- Trunk-based. `main` is always releasable. Branches: `feat/…`, `fix/…`, `docs/…`, `chore/…`.
- **Conventional Commits** (see AGENTS.md). `scripts/check-commits.sh <base>` runs `scripts/lint-commit-msg.sh` on every non-merge commit in the PR range and fails with the offending commits. The rules (whole subject ≤72 characters, blank line before the body, allowed footers) are in CONTRIBUTING.md; `scripts/test-commit-lint.sh` is their test table.
- One PR per build-plan task up to M2, then one PR per group of 2–3 related tasks (one commit per task). PR description: what/why, how tested, doc impact, Code0 usage note (if any).
- Merge with a **merge commit**. `git log --first-parent main` reads as the project story; per-task commits remain inside.
- Branch protection on `main` (settings, not code): require PR, require `verify` + `docker` checks, block force-push and deletion. Solo-repo caveat: allow admin bypass only for emergencies and say so.
- Issues: one per task with the ID from `docs/08` (e.g. `T3.2`); milestones M0–M6; PRs `Closes #n`.

## Repository hygiene files
`README.md` · `LICENSE` (MIT) · `.gitignore` · `.editorconfig` · `.nvmrc` · `.env.example` · `.dockerignore` · `.github/pull_request_template.md` · `.github/dependabot.yml` · `AGENTS.md` · `docs/`.

## Scripts
`scripts/report-deploy.sh` — the one-line CI integration, also the smoke test's client:
```bash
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
```
### Using `report-deploy.sh`
Required variables: `SHIPWATCH_URL`, `SHIPWATCH_API_KEY`, `SERVICE`, `REPO` (`owner/name`), `ENVIRONMENT`, `SHA`. Optional: `STATUS` (default `success`), `DEPLOYED_AT` (ISO time, default now in UTC; fixed once per run so retries are the same fact), `DEPLOYED_BY` (default `GITHUB_ACTOR`), `IDEMPOTENCY_KEY` (default `${GITHUB_RUN_ID}-${SERVICE}-${ENVIRONMENT}` when `GITHUB_RUN_ID` is set). It needs `bash`, `curl` and `jq`, and prints the server's answer (`201`, or `200` with `"duplicate": true` for a repeat). Create the key once with `npm run key:create -- --label ci` and keep it in the repository's secrets.

A step for a GitHub Actions deploy job, after the deploy itself succeeded (use `if: failure()` with `STATUS: failed` to report a failed deploy):
```yaml
- name: Report deploy to Shipwatch
  env:
    SHIPWATCH_URL: ${{ vars.SHIPWATCH_URL }}
    SHIPWATCH_API_KEY: ${{ secrets.SHIPWATCH_API_KEY }}
    SERVICE: api
    REPO: ${{ github.repository }}
    ENVIRONMENT: staging
    SHA: ${{ github.sha }}
  run: bash scripts/report-deploy.sh
```
`scripts/report-deploy.sh` must be available to the job (copy it into the service repository or fetch it in the step).

`scripts/smoke.sh` — see docs/05. It runs in its own compose project (`shipwatch-smoke`) on host port 18080 (`SMOKE_PORT` overrides), so `down -v` at the end never touches a dev stack or its database. `scripts/check-commits.sh` — above. `npm run seed` (`server/src/cli/seed.ts`; it lives beside the key commands because it reuses the ingest service and the GitHub gateway) — reads the newest commits of a public repo (`--repo owner/name`, default `ankonm/shipwatch`; optional `GITHUB_TOKEN`; optional `--now` to pin the moment the story ends) and records 28 events over the last 10 days through the same ingest service as real traffic: three services on that one repo with different offsets. `api` is the healthy pipeline (dev at the newest commit, staging 3 behind, prod 14 behind); `web` has one rollback in staging and one failed deploy in dev; `worker` has gone quiet, so its dev and staging are stale. Every event has an explicit key `seed-<repo>-<service>-<environment>-<n>`, and times come from one anchor (the start of the current hour unless `--now` is given), so running it again in the same database changes nothing. It needs a repo with at least 30 commits. Because it writes to whatever `MONGO_URL` points at and pins the service names `api`, `web` and `worker` to the seed repo, it prints the target (host and database name, never credentials) and refuses to write until it is run with `--yes`; `npm run seed -- --yes`. A database that already has one of those services under another repo is refused with that service and repo named.

## Release
Tag `v1.0.0` after M6 with notes (what's included, known limitations, how to run). Notes can be drafted with `buildChangelog` against the merge history — a small dogfooding moment, optional.
