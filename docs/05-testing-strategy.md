# 05 — Testing strategy

Goal: fast feedback, trustworthy gates, and evidence that tests are *strong*, not just numerous.

## Pyramid
| Layer | Target share | Scope | Runs |
|---|---|---|---|
| Unit | ~65% | `domain/`, config parsing, key hashing, formatters, shared schemas | every save |
| Integration (API) | ~25% | Express app + real Mongo + **fake GitHub gateway** via Supertest | every push |
| Adapter contract | small | GitHub adapter against recorded JSON fixtures; repositories against Mongo | every push |
| Client component | ~10% | Testing Library: cells, badges, forms, states | every push |
| Smoke | 1–2 | `docker compose` + real CI snippet + curl | CI `docker` job |
| Mutation | on demand | Stryker on `server/src/domain` | manual / pre-release |

## Tooling
Vitest in all workspaces (one runner) · Supertest · mongodb-memory-server locally (if `MONGO_URL` is set, use that instead — CI uses a Mongo service container) · @testing-library/react + jsdom · coverage via `@vitest/coverage-v8`.

## Gates (CI fails below these)
| Scope | Lines | Branches |
|---|---|---|
| `server/src/domain/**` | 95% | 90% |
| `server` overall | 85% | 75% |
| `client` | 70% | 60% |

Mutation score on domain is **reported, not gated** (target ≥80%; record in evidence log). Do not chase 100%: untested code must be intentionally untested (`/* v8 ignore */` needs a reason comment).

## Conventions
- Unit tests colocated: `foo.ts` ↔ `foo.test.ts`. Integration: `server/test/integration/*.int.test.ts`.
- Arrange–Act–Assert. One behaviour per test. Names are sentences.
- Table-driven (`it.each`) for domain cases; the tables in `docs/04` map 1:1.
- Builders in `server/test/builders.ts`: `aFact()`, `aCompare()`, `aCommit()` with overrides. No copy-pasted object literals.
- Fakes in `server/test/fakes/`: `FakeGitHub` (scriptable responses + call log), `FixedClock`, `InMemoryCompareCache` where needed.
- No `sleep`, no real network, no wall-clock reads. Time is injected.
- **Never quarantine or skip a flaky test**; find the nondeterminism. (A project about shipping reliably should not ship flaky tests.)
- Don't snapshot-test logic; assert values.

## Server integration test matrix
**Ingest**
- missing / wrong / revoked key → 401, nothing stored
- validation matrix: bad sha length, uppercase sha accepted and normalised, bad env chars, unknown field, future `deployedAt` >5 min, missing required → 400 with `details[].path`
- duplicate idempotency key → 200 `duplicate:true`, one row; 20 concurrent identical posts → exactly one row
- repo mismatch for existing service → 409
- body > 100 kB → 413; limiter configured to 3/min → 4th is 429
- out-of-order events (older `deployedAt` arrives later) → overview unchanged vs in-order
- failed deploy does not replace live version

**Overview / detail / timeline**
- empty DB → `services: []`
- environments ordered by `ENV_ORDER`, unknown last
- FakeGitHub returns ahead / identical / behind / diverged → matching `diff.state` and levels
- FakeGitHub throws rate-limit and 500 → HTTP 200 with `diff.state = unavailable`
- second request for the same SHA pair does **not** call GitHub (call log) — cache works; errors are not cached
- 300-commit compare → `truncated: true`; detail returns ≤50 commits
- unknown service → 404; timeline pagination via `before`

**Lookup:** merged PR contained in dev+staging, not prod · open PR → `not_merged` · unknown PR → 404 · env with no deploy → `contained:null, reason:no_deploy` · short SHA resolves · GitHub down → 502.

**Changes:** window edges inclusive · future `at` → 400 · failed excluded · env default is last in order · service boost reorders · `commitCount` null when GitHub fails (response still 200).

**Contract:** every 2xx body from the real app in this suite is parsed with its shared zod schema. Tests use `contractAgent(app)` (server/test/contract.ts) instead of `request(app)`: it checks each successful response against the schema registered for its route in `ROUTE_SCHEMAS`, and fails a 2xx from a route with no schema. A registry test fails if the app mounts a route with no entry (read from Express itself, so nobody has to remember to list it) or if the registry and the `###` endpoint headings of docs/03 disagree. `expectContract(schema, body)` is still used where a test wants the typed body.

**Health:** `/ready` returns 503 when the repository `ping()` rejects (fake).

## GitHub adapter tests (`server/test/fixtures/github/`)
Fixtures (see server/test/fixtures/github/README.md for which are real captures and which are synthetic; a 250-commit compare is built in code, because the repo has fewer than 250 commits): `compare-ahead.json`, `compare-identical.json`, `compare-diverged.json`, `pull-merged.json`, `pull-open.json`, `commit-resolve.json`, `error-404.json`, `error-403-ratelimit.json`, `error-500.json`. Trim real responses to needed fields. Assert: mapping to `CompareResult`; 404 → `GitHubNotFoundError`; 403/429 with rate-limit headers → `GitHubRateLimitError`; one retry on 5xx then `GitHubUnavailableError`; timeout → `GitHubUnavailableError`.

## Repository tests
Real Mongo: unique `idempotencyKey` violation maps to a typed `DuplicateError`; indexes exist (`listIndexes`); queries respect the compound index (assert via `explain` stage ≠ `COLLSCAN` for the main query).

## Client tests
`EnvCell`: live / never deployed / failed attempt / stale / final env (no age badge). `StatusBadge`: renders text + icon for each level, never colour only. `LookupBar`: rejects empty and invalid input, shows loading, result, not-merged, error. `ChangesPage`: submits time, lists ranked suspects, shows empty state. `api/client.ts`: throws a typed error on non-2xx and on schema mismatch. Mock the api module, not `fetch` internals.

## Smoke test (`scripts/smoke.sh`)
`docker compose up -d --wait` → create key via CLI in the container → run `scripts/report-deploy.sh` twice (dev, staging) with the same snippet shipped in the README → `GET /overview` and assert with `jq`: one service, two cells live, no 5xx → `docker compose down -v`. This proves the documented snippet works.

## Mutation testing (evidence for docs/07, Usage 2)
- `stryker.config.json`: `testRunner: "vitest"`, `mutate: ["server/src/domain/**/*.ts", "!**/*.test.ts"]`, `reporters: ["html","json","clear-text"]`, thresholds `{ high: 85, low: 70, break: null }`.
- Command: `npm run mutate`. Reports in `reports/mutation/` (gitignored); paste the summary table into the evidence log.
- Reading the result: the terminal prints a per-file table (`% score`, `# killed`, `# survived`, `# timeout`, `# no cov`). **Killed** means a test failed on the mutant (good); **survived** means every test still passed, so either a test is missing or the mutant is equivalent (the code means the same thing); **no cov** means no test runs that line. The score is killed (plus timeouts) divided by all counted mutants. Open `reports/mutation/index.html` to see each survivor on its line, and `reports/mutation/mutation.json` for the raw data. For every survivor, write a test that kills it or note why it is equivalent; the run takes minutes, so run it on demand, not on every change.
- Known edge: Vitest runner support is less mature than Jest's. If it is unstable, fall back to a **manual mutation sample**: pick 15 lines in domain code, flip operators or boundaries by hand (`>=`→`>`, `0.5`→`0.6`), run the suite, record caught/missed. Say which method was used.

## Pull request checklist (tests)
New behaviour has a test that failed first · edge cases from `docs/04` covered · no coverage drop · no skipped tests · fixtures updated if GitHub shapes changed.
