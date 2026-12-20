# 03 — Data model and API

All request/response shapes below are defined once as zod schemas in `shared/src/schemas.ts`. This document describes them; the schemas are authoritative. Base path: `/api/v1`. JSON only.

## Collections (Mongoose)

### `deployments` (immutable facts)
| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | |
| `service` | string | `^[a-z0-9][a-z0-9._-]{0,62}$` (lowercased) |
| `repo` | string | `owner/name` (`.` and `..` are not accepted as the name), lowercased; pinned per service by its first event |
| `environment` | string | `^[a-z0-9-]{1,32}$` |
| `sha` | string | 40 hex, lowercase |
| `version` | string? | ≤64 chars, display only |
| `status` | `"success" \| "failed"` | |
| `deployedAt` | Date | event time supplied by CI (default: receive time; see Idempotency key) |
| `receivedAt` | Date | server time |
| `deployedBy` | string? | ≤64 chars |
| `idempotencyKey` | string | ≤128; derived if absent (see below) |

Indexes: `{ idempotencyKey: 1 }` **unique** · `{ service: 1, environment: 1, deployedAt: -1 }` · `{ deployedAt: -1 }`.

### `apikeys`
`{ label, prefix (first 8 chars), keyHash (sha256 hex, unique), createdAt, lastUsedAt?, revokedAt? }`. Key format `sw_<43 chars base64url>`; shown once at creation. The prefix includes `sw_`, so it carries 5 random characters: enough to tell keys apart, not enough to be unique, so `key:revoke --prefix` refuses (and revokes nothing) if more than one active key matches; use `--id` then. `lastUsedAt` is updated after the response is decided and never delays or fails a request; it is skipped when the stored value is under 60 seconds old, so it is accurate to about a minute. Every authentication failure (missing, malformed, unknown, revoked) is the same 401 with the same message; the server logs one `warn` line per refusal with the request id and, for a value shaped like our keys, its 8-character prefix, never the key.

CLI, run from the repo root; it needs only `MONGO_URL` (read from `.env` if there is one, silently if not):
- `npm run key:create -- --label <label>` prints the key once and stores only its hash.
- `npm run key:list` prints id, label, prefix, created, last used and status (`active` or `revoked`) for every key, oldest first. It never prints a key or a hash.
- `npm run key:revoke -- --id <id>` revokes exactly that key; an id cannot match two keys.
- `npm run key:revoke -- --prefix <prefix>` revokes the one active key with that prefix. If none or several match it revokes nothing; for several it prints their ids and says to use `--id`.
- Exactly one of `--prefix` and `--id` is required. Revoking an already revoked key is refused.

### `comparecache`
`{ repo, base, head, status, aheadBy, behindBy, totalCommits, commits: [{sha, message(first line ≤200), author, date, url}] (≤250), fetchedAt }`. Unique index `{ repo, base, head }`. Only successful lookups are stored. `truncated = totalCommits > commits.length` (derived).

Services and environments are **derived** from `deployments`; there is no registry collection (ADR-0002). Known race: two simultaneous first events for a new service with different repos — accepted, documented.

## Idempotency key
Client-supplied `idempotencyKey`, else `sha256(service|environment|sha|status|deployedAt-ISO)` hex. Status is part of the key, so a failed and a successful report for the same service, environment, sha and moment are two facts; the repo is not, because a service is pinned to one repo. Recommended CI value: `${GITHUB_RUN_ID}-${service}-${environment}` so retries of the same run dedupe, separate runs do not, and one run that deploys several services to the same environment stores every one of them (the key is unique across the whole collection).

If a request has neither `idempotencyKey` nor `deployedAt`, the derived key uses the receive time, so a retried request is stored twice. `scripts/report-deploy.sh` therefore always sends `deployedAt`, fixed once per invocation, so its retries derive the same key. Outside GitHub Actions, pass your CI's run ID as `IDEMPOTENCY_KEY` to make re-runs of a job dedupe as well.

## Error shape
```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request", "details": [{ "path": "sha", "message": "must be 40 hex characters" }] } }
```
| Code | HTTP | When |
|---|---|---|
| `VALIDATION_ERROR` | 400 | zod failure, unknown fields on ingest, bad query params |
| `UNAUTHORIZED` | 401 | missing/invalid/revoked `x-api-key` |
| `NOT_FOUND` | 404 | unknown service / PR |
| `CONFLICT` | 409 | event's `repo` differs from the service's pinned repo |
| `PAYLOAD_TOO_LARGE` | 413 | body > 100 kB |
| `RATE_LIMITED` | 429 | limiter |
| `UPSTREAM_ERROR` | 502 | only where GitHub is *required* (lookup by PR); never for overview/detail |
| `INTERNAL` | 500 | anything else; message is generic, details are in logs |

## Write endpoints

### `POST /deployments` — requires `x-api-key`
```json
{
  "service": "api",
  "repo": "acme/shop-api",
  "environment": "staging",
  "sha": "9fceb02d0ae598e95dc970b74767f19372d61af8",
  "version": "v1.4.2",
  "status": "success",
  "deployedAt": "2026-12-18T09:30:00Z",
  "deployedBy": "ankon",
  "idempotencyKey": "8123-api-staging"
}
```
Required: `service, repo, environment, sha, status`. `service` and `repo` are lowercased and `sha` is normalised to lowercase. `deployedAt` is ISO 8601 with `Z` or an offset and may not be >5 minutes in the future (checked by the server, which owns the clock). Unknown fields → 400.
Responses: **201** `{ "id": "…", "duplicate": false }` · **200** `{ "id": "…", "duplicate": true }` (same idempotency key; stored record returned, nothing written).

Order of checks: authentication (401), body size (413) and JSON syntax (400) first, then the body schema (400, one `details[]` entry per problem; an unknown field is reported under its own name, a problem with the whole body under `body`), then the 5-minute `deployedAt` limit (400, path `deployedAt`; exactly +5:00 is accepted), then the repository pin (409), then the insert. A service is pinned to the repository of its first event, **whatever that event's status**. Because the pin is checked before the duplicate lookup, a retry that names a different repository is a 409, not a duplicate. A reused `idempotencyKey` with a different payload is still a **duplicate** (200): the stored record wins and the new payload is ignored. When the key is derived, the time is hashed as its parsed instant, so `…00Z`, `…00.000Z` and `+01:00` spellings of one moment are the same report. Ingest never calls GitHub.

## Read endpoints (no auth in v1, ADR-0004)

### `GET /overview`
```json
{
  "generatedAt": "2026-12-18T12:00:00.000Z",
  "environments": ["dev", "staging", "prod"],
  "services": [{
    "name": "api", "repo": "acme/shop-api",
    "cells": [{
      "environment": "staging",
      "live": { "sha": "9fceb02…", "shortSha": "9fceb02", "version": "v1.4.2",
                "deployedAt": "2026-12-18T09:30:00.000Z", "deployedBy": "ankon", "kind": "deploy" },
      "age": { "days": 0.1, "level": "ok" },
      "lastAttempt": null
    }],
    "promotions": [{
      "from": "staging", "to": "prod",
      "diff": { "state": "ahead", "aheadBy": 14, "level": "warn", "truncated": false }
    }]
  }]
}
```
- `environments` is the configured `ENV_ORDER` names in order (even before anything is deployed there), then any other environment seen in the data, alphabetically. The overview has one 8-second budget: a promotion whose compare has not finished by then is `unavailable`, and everything else is still returned.
- `cells` contains **every** environment in `environments`; `live` is `null` if never deployed. `age.level` is `ok|warn|stale` for non-final environments and `none` for the final one (and when `live` is null).
- `lastAttempt` = most recent *failed* deploy newer than the live one (or any failed deploy if none is live), else `null`: `{ "status": "failed", "at": "…", "sha": "…" }`.
- `diff.state` ∈ `in_sync | ahead | target_ahead | diverged | unknown | unavailable`.
  - `ahead` → `aheadBy`, `level` (`ok|warn|stale`), `truncated`.
  - `target_ahead` → `targetAheadBy` (e.g. a hotfix went straight to prod), `level: "warn"`.
  - `diverged` → `aheadBy`, `targetAheadBy`, `level: "warn"`.
  - `in_sync` → `level: "ok"`. `unknown` (one side never deployed) and `unavailable` (GitHub failed) → `level: "none"`.

### `GET /services/:name`
Same `name, repo, cells`, plus for each promotion `commits: PendingCommit[]` (oldest → newest, **max 50**; always present, empty unless `state = ahead`). When more are pending, these are the **oldest 50**, the ones that would ship first (GitHub's compare also returns the oldest commits first). The UI then says "Showing the oldest 50 of N pending commits", with N = `aheadBy`:
`{ "sha", "shortSha", "title", "author", "date", "url", "prNumbers": [123] }`. 404 if the service has no events. Like the overview it has an 8-second budget: a pair whose compare has not finished then is `unavailable` with no commits.

### `GET /services/:name/timeline?environment=&limit=50&before=<cursor>`
`{ "entries": [{ "id", "environment", "sha", "shortSha", "version", "status", "kind", "deployedAt", "deployedBy" }], "nextBefore": "<cursor>|null" }`, newest first: the exact reverse of `deriveTimeline`'s order, so `deployedAt` descending, then `id` descending. `kind` ∈ `deploy | redeploy | rollback | failed`. `limit` 1–200. Entries come from the last 90 days plus each environment's latest success (ADR-0006), so older history is not listed. The cursor is opaque to clients and encodes the last entry's `deployedAt` and `id`, so entries that share a timestamp are never skipped or repeated across pages; a malformed cursor → 400.

### `GET /lookup?service=api&pr=123` or `&sha=<7–40 hex>`
Exactly one of `pr`, `sha`. Short SHAs are resolved to full SHAs through GitHub.
```json
{ "service": "api",
  "target": { "sha": "…", "shortSha": "…", "prNumber": 123, "title": "Fix retry loop" },
  "state": "ok",
  "environments": [
    { "environment": "dev",     "deployedSha": "…", "contained": true },
    { "environment": "staging", "deployedSha": "…", "contained": true },
    { "environment": "prod",    "deployedSha": null, "contained": null, "reason": "no_deploy" }
  ] }
```
`state: "not_merged"` (open or closed-unmerged PR) returns `environments: []`, and `target.sha` is the PR's head commit (it has no merge commit). `environments` lists the same columns as the overview (the configured `ENV_ORDER` names, then any others seen), so an environment with nothing deployed still appears with `reason: "no_deploy"`; an environment whose deploys all failed counts as not deployed. The 8-second budget covers the per-environment compares; finding the PR or resolving a short sha comes first and has only the gateway's own limits (5 seconds per attempt, one retry on a 5xx). GitHub answers an ambiguous short sha the same way as an unknown one (422 "No commit found"; checked with a 1-character prefix that matches 7 commits), so both are a 404; use a longer sha. A full 40-character `sha` is not checked against GitHub; if it does not exist, each environment's compare fails and shows `reason: "unavailable"`. `contained` is `true|false|null`; `reason` ∈ `no_deploy | unavailable`. Unknown PR → 404; GitHub down → 502 (the only read path that requires GitHub).

### `GET /changes?at=<ISO>&windowMinutes=120&environment=prod&service=api`
`at` required and not in the future; `windowMinutes` 1–1440 (default 120); `environment` default = last in `ENV_ORDER`; `service` optional (boosts, does not filter).
```json
{ "at": "…", "windowMinutes": 120, "environment": "prod",
  "suspects": [{ "rank": 1, "score": 0.92, "service": "api", "environment": "prod",
                 "sha": "…", "shortSha": "…", "version": "v1.4.2", "kind": "deploy",
                 "deployedAt": "…", "deployedBy": "ankon", "minutesBefore": 12,
                 "previousSha": "…", "commitCount": 5 }] }
```
`commitCount` is best-effort and only for the top 5 (one GitHub compare, previous→this): `ahead` gives how many commits ahead, `identical` gives 0, and a rollback or split history (`behind`, `diverged`) gives `null`; it is also `null` when there is no previous deploy, when GitHub fails, or when the 8-second budget ends, and the response is still 200. History is read from 90 days before `at` (ADR-0006), so a previous deploy older than that is unknown and `previousSha` is `null`; `at` itself may be any time in the past. Max 10 suspects. `minutesBefore` is a whole number of minutes; `previousSha` is `null` for the first deploy of a service in that environment.

### `GET /health` → `{ "status": "ok" }` · `GET /ready` → 200 `{ "status": "ok" }` or 503 `{ "status": "unavailable", "check": "mongo" }`

### Should-tier
`GET /badge/:service/:environment.svg` — small SVG showing the live version.

## Security notes
Body limit 100 kB (read only after the key is checked) · `x-api-key` redacted in logs · ingest uses `.strict()` schemas · no stack traces in responses. Every response carries helmet's headers, and `/api` is rate limited per IP (`RATE_LIMIT_PER_MIN`, 429 `RATE_LIMITED`), except `/health`, `/ready` and `POST /deployments`.
