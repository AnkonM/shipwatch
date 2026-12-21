# Shipwatch

See which version of every service is live in each environment, what's waiting to ship, and what changed before an incident.

[![CI](https://github.com/AnkonM/shipwatch/actions/workflows/ci.yml/badge.svg)](https://github.com/AnkonM/shipwatch/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

![The Shipwatch overview: one row per service with the live version, deploy age and promotion status in dev, staging and prod](docs/images/overview.png)

![A 30-second walkthrough: the overview, a service with its pending commits and timeline, a "is my change live?" lookup, and the "What changed" suspects view](docs/images/demo.gif)

## Why

Small teams struggle to answer three everyday questions quickly: **Is my fix live? What is waiting on staging? What changed right before things broke?** The answers are scattered across CI logs, GitHub and chat. Shipwatch keeps one record of every deploy your CI reports and answers those questions on one read-only page.

| Who | Asks |
|---|---|
| Developer | Is my PR live? |
| QA or product | What is on staging that I should test? |
| On-call engineer | What changed before 14:05? |
| Release manager | What ships if we promote staging to prod? |

## Features

- **Environment grid.** Live version, deploy time and deployer per service and environment, in the order you configure. A failed deploy never replaces the live version; it shows as "last attempt failed".
- **Pending changes.** For each step of the pipeline (dev to staging, staging to prod), the commits waiting to ship, with PR links where the commit message names one.
- **Staleness.** Age badges for pre-production environments and "N ahead" badges for promotions. Badges use text and an icon, never colour alone.
- **Is my change live?** Enter a PR number or commit SHA; each environment answers yes, no or unknown.
- **What changed?** Enter an incident time and see the deploys just before it, ranked by a documented score. It is a ranking heuristic, not root-cause analysis.
- **Timeline.** Every event for a service, labelled deploy, redeploy, rollback or failed.
- **Safe ingest.** Duplicates and retries store one fact, out-of-order events cannot corrupt state, and a GitHub outage never loses a deploy.

| Service page: live versions and pending commits | Lookup: is a commit live? |
|---|---|
| ![A service page listing the live version in each environment and the commits waiting between dev and staging and between staging and prod](docs/images/service.png) | ![A lookup result for a commit SHA: yes in dev, no in staging and prod, with the version live in each](docs/images/lookup.png) |

| Timeline with a rollback | What changed? |
|---|---|
| ![A service timeline showing a failed deploy, deploys and a rollback in staging, newest first](docs/images/timeline.png) | ![The What changed page listing one ranked suspect: an api deploy to prod 60 minutes before the incident time](docs/images/changes.png) |

<img src="docs/images/mobile-overview.png" width="260" alt="The overview on a phone: services stacked as cards with their environments listed under each">

## Technologies used

| Technology | What it is used for |
|---|---|
| TypeScript (strict, ESM) on Node 22 | All code: server, client, shared contract and CLI tools |
| Express 5 | The HTTP API, and serving the built UI in production |
| MongoDB with Mongoose | Storing deploy events, API key hashes and cached compare results |
| zod | Validating every input at the edge, and the shared API contract between server and client |
| React, Vite, React Router | The read-only dashboard |
| TanStack Query | Loading, caching and refreshing data in the UI |
| Octokit (`@octokit/rest`) | Asking GitHub what sits between two commits, behind a swappable interface |
| pino and pino-http | Structured logs with secrets redacted and a request ID on every line |
| helmet and express-rate-limit | Security headers and per-IP request limits |
| Vitest, Supertest, Testing Library, mongodb-memory-server | Unit, API and component tests, with a real in-memory MongoDB for the API tests |
| Stryker | Mutation testing of the domain logic |
| ESLint and Prettier | Linting and formatting |
| Docker and Docker Compose | One production image plus MongoDB, and the end-to-end smoke test |
| GitHub Actions and Dependabot | CI (lint, typecheck, tests, coverage gates, Docker build) and dependency updates |

## Setup, installation and running

You need Docker. Optionally set `GITHUB_TOKEN` in your shell to raise GitHub's rate limit while seeding.

```bash
git clone https://github.com/AnkonM/shipwatch && cd shipwatch
docker compose up --build -d
docker compose exec app node server/dist/cli/keyCreate.js --label demo
docker compose exec -e GITHUB_TOKEN app node server/dist/cli/seed.js --repo AnkonM/shipwatch --yes
```

Then open http://localhost:8080. The key command prints an API key once; keep it for the next section. The seed command writes 28 demo events for three services (`api`, `web`, `worker`) using the real commits of a public repository, so the "waiting to ship" lists are real.

If the seed command says GitHub is not available (GitHub allows 60 requests an hour without a token), set `GITHUB_TOKEN` in your shell and run it again.

## Report a deploy from CI

Your pipeline tells Shipwatch after each deploy. `scripts/report-deploy.sh` does it with `curl` and `jq`:

```bash
SHIPWATCH_URL=http://localhost:8080 SHIPWATCH_API_KEY=sw_... \
SERVICE=api REPO=owner/name ENVIRONMENT=staging SHA=$(git rev-parse HEAD) \
bash scripts/report-deploy.sh
```

A GitHub Actions step, after the deploy itself succeeded (use `if: failure()` with `STATUS: failed` to report a failed deploy):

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

Retries are safe: the script fixes the deploy time and derives an idempotency key from the run, so the same run reports the same fact once. The full request and response shapes are in [docs/03](docs/03-data-model-and-api.md).

## Architecture

One repository, three npm workspaces (`server`, `client`, `shared`) and one production container. The Express server also serves the built React app, so a running system is two pieces: the app and MongoDB.

```mermaid
flowchart LR
  CI[CI pipeline<br/>report-deploy.sh] -->|POST /api/v1/deployments<br/>x-api-key| API
  subgraph app[Shipwatch container]
    UI[React SPA<br/>static files] --- API[Express API]
  end
  Browser --> UI
  Browser -->|GET /api/v1/*| API
  API --> DB[(MongoDB)]
  API -->|compare, PR lookup<br/>read-only, cached| GH[GitHub REST API]
```

Inside the server, calls only go downward, and the domain logic is pure functions with no I/O:

```mermaid
flowchart TB
  http[http: routes + middleware<br/>zod parse, auth, error mapping] --> svc[services: use-cases]
  svc --> dom[domain: pure functions]
  svc --> repo[repositories: Mongoose]
  svc --> gw[gateways: GitHub]
  repo -. implements .-> ri[(interfaces in services/ports.ts)]
  gw -. implements .-> ri
```

Services reach MongoDB and GitHub only through interfaces, which is why almost everything is tested with in-memory fakes. The request and response shapes are zod schemas in `shared/`, used by the server to validate and by the client to parse. More detail, including the ingest and overview sequence diagrams, is in [docs/02](docs/02-architecture.md).

## Design decisions and trade-offs

- **Store facts, derive state.** Deploy events are immutable; "what is live" and "was this a rollback" are computed on read, so late or duplicate events cannot corrupt anything. Cost: each read processes recent events. [ADR-0002](docs/adr/0002-store-facts-derive-state.md)
- **Ingest never calls GitHub.** CI pushes a small event to the API; only reads consult GitHub, to explain what sits between two commits. A GitHub outage cannot lose a deploy. [ADR-0001](docs/adr/0001-push-based-ingest.md)
- **Compare by SHA and cache forever.** Commits are immutable, so a compare result for a pair of full SHAs never changes and is cached without expiry; errors are never cached. PR numbers come from commit messages, which saves a GitHub call per commit. [ADR-0005](docs/adr/0005-compare-by-sha-and-cache-forever.md)
- **Degrade, don't fail.** If GitHub is down or rate-limited, the overview still renders with the diff fields marked `unavailable`. [docs/02](docs/02-architecture.md#resilience-principles)
- **Bounded history.** Reads look back 90 days, plus each environment's latest success, so live state is always right and reads stay cheap. [ADR-0006](docs/adr/0006-bounded-history-for-reads.md)
- **One shared contract package.** `shared/` holds only the zod schemas and the types inferred from them. [ADR-0003](docs/adr/0003-monorepo-with-shared-contract.md)
- **Unauthenticated reads in v1.** Ingest needs an API key (only its SHA-256 hash is stored); the dashboard does not. Run it on a private network or behind a proxy that adds authentication. [ADR-0004](docs/adr/0004-unauthenticated-read-api-v1.md)

## Testing

Most of the logic lives in pure functions, so most of the tests are fast unit tests; a smaller set of API tests runs against a real MongoDB; one end-to-end smoke test runs the whole stack in Docker Compose. No test touches the real network: GitHub is faked behind its interface or replaced by recorded fixtures.

| Layer | What it checks | Run it |
|---|---|---|
| Unit (domain, services, client) | pure logic, tables of cases, permutation checks on event order, components in jsdom | `npm run test:unit` |
| Integration | the HTTP API end to end with a real MongoDB (in-memory server locally, a service container in CI) | `npm run test:int` |
| Smoke | `docker compose up`, create a key, report deploys with `report-deploy.sh`, read the overview | `npm run smoke` |

Current numbers, from a fresh run on `main` on 2026-12-20:

- **1,183 tests** in 77 files (1,084 unit, 99 integration), all passing.
- **Coverage** (lines / branches): server domain 100% / 98.1%, rest of the server 93.1% / 87.8%, client 99.7% / 98.9%, shared 100%. CI fails below these gates: domain 95 / 90, server 85 / 75, client 70 / 60.
- **Mutation score: 97.05%** on `server/src/domain` (395 mutants killed, 12 survived), measured with Stryker. Run `npm run mutate` to reproduce it; it takes under a minute.

Coverage says which code ran; the mutation score says whether the tests would notice if that code were wrong. The test rules and fixtures are in [docs/05](docs/05-testing-strategy.md).

## AI development experience

I used Code0, Frigga's VS Code extension, in four planned ways, and a second AI coding assistant for much of the rest (below). Every number here comes from [docs/evidence/code0-evidence-log.md](docs/evidence/code0-evidence-log.md), which I filled in as I worked; the log has the full detail for each use. Where I did not measure something, I say so.

| Use | What I asked Code0 | What I checked myself | Result |
|---|---|---|---|
| Task 1: Planned mode | A plan for milestone M1 and for M2, from the repo's docs | Compared each plan with the specs and the repo rules; built M1 test-first by hand | 25 open questions, 8 of which changed the design. I rejected its commit step (it adds trailers this repo refuses) and a few defaults. It made 0 commits: the plans were useful, the execution was not |
| Task 2: Test Writer | Missing tests for four domain files | Measured with mutation testing before and after; judged each test against the spec | 99 proposed, 17 kept, 82 rejected (83% noise). Mutation score 93.84% to 95.52%. It surfaced a real bug (an emoji could be cut in half in a title) and led me to a second |
| Task 3: Security Reviewer | A review of a branch with 6 planted flaws (answer key sealed by hash), then of the real code | Reproduced every finding with a test or a request; cross-checked with npm audit, hadolint and gitleaks | Found 6 of 6 planted flaws. On `main`, 3 of 12 findings were real defects (fixed, with regression tests), 8 were documented choices and 1 was a false positive |
| Task 4: PR review gate | PR Reviewer and Spec Keeper on pull requests from #46 to #85 | Accepted a finding only after reproducing it or comparing the two documents | Examples: a retried abort signal, a 404 on dotted service names, a slow `/changes` (4.5 million loop steps down to under 60,000), a body parsed before the key was checked. I had no baseline of my own review notes, so "unique catches" is not measured |

**Where Code0 did not help.** A plan session is tied to one branch, which broke my one-branch-per-task rule and lost two runs. Most of Test Writer's output was noise. Reviews were uneven: some line references were wrong, some reports did not run the tests, and #56 with #57, #71, #72, #84 and #85 were reviewed after merging. I did not do the optional Functions and Code Graph check or the client Test Writer round, and my first usage screenshot was not a clean baseline.

**Lessons.** A finding was only useful once I could check it with a failing test, a measurement or a document. Mutation testing told me what coverage could not: line coverage stayed at 100% while the score rose from 93.84% to 97.05%. My own triage needed a second look: I called three surviving mutants equivalent and was wrong. And a planner's defaults must be read against the repo's rules.

**Other AI tools.** Much of the implementation and documentation was written with an AI coding assistant, Claude Code, using Claude models from Anthropic. I reviewed the code, ran it and the tests, and can explain it. Commits are authored under my own account and carry no AI trailers; this section is where AI use is disclosed.

## Known limitations

Shipwatch is a v1 and these are the places where it is deliberately simple. Each is a decision, not an oversight.

- **No authentication on reads.** Anyone who can reach the dashboard can see service names, repository names, SHAs and deploy times. Run it on a private network or behind an authenticating proxy ([ADR-0004](docs/adr/0004-unauthenticated-read-api-v1.md)).
- **Rate limiting is basic.** The limiter is in memory, so each instance counts on its own, and the server does not trust proxy headers: behind a proxy, all clients share one address.
- **GitHub's unauthenticated rate limit applies** unless `GITHUB_TOKEN` is set (60 requests an hour). Compare results are cached, so this mostly affects a first view of a new pair of environments. A compare that GitHub cannot find is not cached and is asked again on each render.
- **A service's repository is pinned by its first event.** There is no service registry, so two simultaneous first events for a new service that name different repositories can both be stored. This is accepted for v1 ([ADR-0002](docs/adr/0002-store-facts-derive-state.md)).
- **Rolling forward to an earlier SHA is labelled a rollback.** Classification looks at SHA history only, not at which commit is an ancestor of which.
- **History is a 90-day window.** Returning to a version last deployed before the window is labelled a plain deploy, and there is no retention policy for old events ([ADR-0006](docs/adr/0006-bounded-history-for-reads.md)).
- **Timeline cost grows with deploys.** `deriveTimeline` copies a list for every successful deploy, so cost grows roughly with the square of the deploys per environment inside the window. Fine at demo scale.
- **PR links come from commit messages** (`(#123)` or `Merge pull request #123`). A rebase-merged commit without a number shows no PR link ([ADR-0005](docs/adr/0005-compare-by-sha-and-cache-forever.md)).
- **Diffs over 250 commits are truncated.** GitHub's compare returns at most 250 commits; the UI says so instead of paginating.
- **A MongoDB outage means reads fail** with a 500. There is nothing to show without the data; ingest and reads recover when the connection does.
- **Not built:** the README badge endpoint, and a changelog view (the `buildChangelog` function exists but nothing calls it). The UI has a single dark theme.
- **Development-only advisories.** `npm audit` reports 8 advisories (5 moderate, 3 critical) in test and mutation tooling (`mongodb-memory-server`, Stryker and their dependencies). `npm audit --omit=dev` reports none, and the production image installs no development dependencies.

## Next steps

- Read access control (a read token or SSO), the largest gap before a real deployment.
- Alerts, for example a Slack message when a service goes stale or a deploy fails.
- Non-deploy events such as configuration, feature-flag or migration notes on the timeline.
- A Kubernetes poller as a second source of deploy events for teams without a CI step.
- A retention policy and, if event counts grow, a materialised view instead of deriving on read.
- A metrics endpoint, and a shared rate-limit store for multi-instance deployments.
- Expose the changelog and the README badge that already have specs in [docs/01](docs/01-prd.md).

## Project structure

```
server/    Express API
  src/domain/        pure logic (no I/O); most tests live here
  src/services/      use-cases: orchestrate repositories, gateways and domain
  src/repositories/  Mongo access (Mongoose), behind interfaces
  src/gateways/      GitHub client, behind an interface
  src/http/          routes, middleware, error mapping
  src/cli/           key:create, key:list, key:revoke, seed
client/    React + Vite UI (read-only)
shared/    zod schemas = the API contract (types inferred from them)
scripts/   report-deploy.sh, smoke.sh, check-commits.sh
docs/      specs, ADRs, evidence log
```

## Development

Node 22 and Docker (the integration tests use an in-memory MongoDB). Copy `.env.example` to `.env` to change settings; every variable is validated at boot.

| Command | Purpose |
|---|---|
| `npm run dev` | server (8080) and client (5173, proxies `/api`) |
| `npm run lint` / `npm run typecheck` | ESLint and Prettier check / `tsc -b` |
| `npm test` | unit and integration tests, all workspaces |
| `npm run test:coverage` | tests with the coverage gates |
| `npm run mutate` | mutation testing of `server/src/domain` (slow) |
| `npm run seed -- --repo owner/name --yes` | demo data from a public repo |
| `npm run key:create -- --label ci` | create an ingest API key (shown once) |
| `npm run smoke` | end-to-end check with Docker Compose |

Commits follow [Conventional Commits](CONTRIBUTING.md), are checked in CI, and carry no AI trailers. AI assistance is disclosed in the "AI development experience" section instead. Branching, pull requests and the rules for contributors, human or automated, are in [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md). The specs behind the code are in [docs/](docs/).

## License

[MIT](LICENSE)
