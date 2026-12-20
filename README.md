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

## Quick start

You need Docker. Optionally set `GITHUB_TOKEN` in your shell to raise GitHub's rate limit while seeding.

```bash
git clone https://github.com/AnkonM/shipwatch && cd shipwatch
docker compose up --build -d
docker compose exec app node server/dist/cli/keyCreate.js --label demo
docker compose exec -e GITHUB_TOKEN app node server/dist/cli/seed.js --repo AnkonM/shipwatch --yes
```

Then open http://localhost:8080. The key command prints an API key once; keep it for the next section. The seed command writes 28 demo events for three services (`api`, `web`, `worker`) using the real commits of a public repository, so the "waiting to ship" lists are real.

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

Current numbers, from a fresh run on `main`:

- **1,183 tests** in 77 files (1,084 unit, 99 integration), all passing.
- **Coverage** (lines / branches): server domain 100% / 98.1%, rest of the server 93.1% / 87.8%, client 99.7% / 98.9%, shared 100%. CI fails below these gates: domain 95 / 90, server 85 / 75, client 70 / 60.
- **Mutation score: 97.05%** on `server/src/domain` (395 mutants killed, 12 survived), measured with Stryker. Run `npm run mutate` to reproduce it; it takes under a minute.

Coverage says which code ran; the mutation score says whether the tests would notice if that code were wrong. The test rules and fixtures are in [docs/05](docs/05-testing-strategy.md).

## AI development experience

This project was built with Code0, Frigga's VS Code extension, used in four planned ways. Everything below comes from [docs/evidence/code0-evidence-log.md](docs/evidence/code0-evidence-log.md), which I filled in as I worked. Where a number was not measured, the log says "not measured" and so does this page. Code0 ran on a Claude backend.

### Use 1: Planned mode for milestone plans

- **Context.** Before M1 (domain core) and M2 (contract, config, ingest) I had Code0 write a plan from the repository's docs. Plans were used for these two milestones only.
- **What I asked.** The same prompt for each milestone: read the docs and the repo, produce tasks, test lists and open questions.
- **What it produced.** M1: 9 tasks, 29 subtasks, 10 open questions. M2: 7 tasks in 4 phases, 15 open questions, plus test lists, a command allowlist and risks. The M2 plan read the repository state, spotted that two docs disagreed about how a duplicate insert is reported, and kept dangerous commands (`docker compose down -v`, `--no-verify`, `npm audit fix`) off its allowlist.
- **What I verified independently.** I compared each plan with `AGENTS.md`, `docs/02`, `docs/03`, `docs/05` and `docs/08`, and built every M1 task test-first outside Code0, checked by lint, typecheck, tests, the coverage gate, Stryker and the commit check.
- **What I changed or rejected.** M1: I rejected an extra task and a default that put the domain types in the wrong package, and a default that left the coverage gate until M5. I rejected both plans' commit step, which added `Co-authored-by` trailers that this repository's commit check refuses. M2: I rejected a stale "T2.1 is unpushed" assumption (it had been merged) and a final task in which Code0 would have logged its own usage.
- **Outcome.** Four of M1's ten open questions changed the design (title truncation length, PR-number order, suspect details, changelog format) and are now written into `docs/04`. In M2 its answers changed the design in four places, including starting without MongoDB and failing writes fast during an outage, which I checked by running the real server through an outage. Execution was weaker: Code0 wrote T2.2 and T2.3 but could not commit or install packages, so I did that for it; T2.4 to T2.6 were built outside Code0. Code0 made 0 commits. In my review of its two tasks I found 1 defect (T2.3: no test could tell the sort by `_id` from insertion order, found with a hand-made mutant, fixed) and 3 smaller points, with none in the production code.

### Use 2: Test Writer and mutation testing

- **Context.** After the M1 domain code was written and tested by hand.
- **What I asked.** To propose missing tests for four domain files with surviving mutants (`timeline`, `pending`, `sha`, `changelog`).
- **What it produced.** 99 tests, all passing against the existing code.
- **What I verified independently.** I measured with Stryker before and after, ran it once with bailing disabled so every killing test was recorded, and judged each proposal against `docs/04`. Before Test Writer ran I had already triaged the 22 surviving mutants: 7 real gaps, 15 equivalent.
- **What I changed or rejected.** I kept 17 tests (16 as proposed, 1 after moving its fixture into the test) and rejected 82: 63 duplicated an existing case, 15 pinned behaviour the spec does not state, 3 repeated a rule already enforced by a helper and 1 was tied to an error message. That is 83% noise.
- **Outcome.** The mutation score went from 93.84% (335 of 357) to 95.52% (341 of 357); it is now 97.05% (395 of 407) with the later code. Test Writer killed 6 of my 7 real gaps and none of the 15 I called equivalent. It also surfaced a real bug: title truncation could split an emoji; and a second, padded merge commits losing their PR number, was raised while reviewing its output. Both were fixed test-first. Line coverage did not move (100% before and after), so the gaps were weak assertions, not unexecuted code. One of my "equivalent" verdicts was later shown wrong for three mutants.

### Use 3: Security Reviewer, with a canary

- **Context.** On the code after the M5 hardening work.
- **What I asked.** First a canary run: a branch with six planted flaws, whose answer key I sealed by publishing its SHA-256 in the log before the run. Then the same review on `main`.
- **What it produced.** The canary: 6 of 6 planted flaws found (non-constant-time key comparison, stack traces in responses, no body-size limit, API key in logs, root container, an unsafe `pull_request_target` workflow), with correct files and severities, plus 3 real extra findings. On `main`: 12 findings.
- **What I verified independently.** I checked the answer key's hash again before scoring. For each `main` finding I read the code or reproduced it (a failing test, a real HTTP 500), and ran `npm audit`, `hadolint` and `gitleaks` as separate checks.
- **What I changed or rejected.** 3 findings were real defects and were fixed with regression tests: failed ingest attempts were not throttled, `owner/..` was accepted as a repository name, and broken percent-encoding gave a 500. 8 pointed at real properties that are documented or accepted choices (for example unauthenticated reads, [ADR-0004](docs/adr/0004-unauthenticated-read-api-v1.md)) and I marked them won't fix. 1 was deliberate behaviour (false positive). `gitleaks` matched the canary's SHA-256 as a "key": a false positive.
- **Outcome.** Recall on the canary 6 of 6. On `main`, 3 of 12 findings (25%) were real defects, with 3 fix commits and 6 regression tests. One of the three was a gap I had introduced when exempting ingest from the rate limit.

### Use 4: PR review gate (PR Reviewer and Spec Keeper)

- **Context.** On pull requests, from the planning docs (#46) through M4 (#85).
- **What I asked.** PR Reviewer to review the diff; Spec Keeper to check the docs against the code and each other.
- **What it produced.** Explicit finding counts for 9 reviews: 10, 6, 11, 11, 7, 12, 6, 7 and 2 (#46, #47, #56 with #57, #78, #79, #81, #83, #84, #85), plus reviews of #71 and #72 recorded without a total.
- **What I verified independently.** I only recorded a finding as accepted after reproducing it, by a test that failed before the fix, by a measurement, or by comparing the two documents. For example: a real `AbortSignal.timeout` was retried as if it were a server error (#78, failing test, found from Octokit's source); a service name containing a dot returned 404 on reload (#83); `/changes` took 4,510,519 loop steps for 3,000 events and under 60,000 after the fix (#81); the body was parsed before the API key was checked (#71, #72).
- **What I changed or rejected.** Most documentation findings were spec defects and I fixed the spec: for example that the recommended idempotency key dropped a second service deployed in the same run (#46, fixed in #48). I rejected, with a reason each time, findings such as a request to allow `Co-authored-by` trailers, and an "ambiguous short SHA" message, which I tried against GitHub and found indistinguishable from an unknown SHA. One finding (a possible 500 on a concurrent duplicate) I could not reproduce in 5 rounds of 60 identical concurrent events, so I left the code unchanged and kept a test as a guard.
- **Outcome.** Every finding, with its verdict, how I reproduced it and what became of it, is in the log's finding ledger; the examples above are the largest. The log has no baseline of my own review notes (that PR-template section was dropped on 2026-12-19), so I cannot say how many of these findings I would have found anyway, and "unique catches" is not measured. Escaped defects after merge were not recorded.

### Where Code0 did not help

- **Plans are tied to one branch.** A plan session stores one branch and every phase run switches back to it, which broke the one-branch-per-task rule: after T2.2 and T2.3 merged, a run on the stale branch refused to continue and two runs were lost.
- **The allowlist was too narrow to finish a task.** Code0 could not run `git`, `npm install` or `prettier --write`, so a person had to commit and install after every task. Net result: 0 Code0 commits.
- **Test Writer was mostly noise** (83% of proposals rejected), though none of its tests was wrong.
- **Reviews were uneven.** Some line references were wrong (for example `docs/06:870` in a 131-line file), several review reports say they did not run the tests or CI, and some reviews happened after the merge: #56 with #57, #71, #72, #84 and #85.
- **Not done.** The optional Functions and Code Graph check, and a clean usage baseline: the first Session Usage screenshot was taken after two earlier Code0 runs.

### Lessons

- A finding was only useful once it could be checked. Every accepted item in the log has a failing test, a measurement or a document to point to; the ones I could not check I left alone.
- Mutation testing told me something coverage could not: coverage stayed at 100% lines while the score went from 93.84% to 97.05%.
- My own triage needs a second look. I called three surviving mutants equivalent and a later review showed they were not.
- A planner's defaults have to be read against the repository's rules. The plans proposed things the repository forbids (commit trailers, in both) or contradicts (the types location and no coverage gate, in M1), and I caught these only because I read the plan against `AGENTS.md` and the docs.

### Other AI tools

Much of the implementation and documentation was written with an AI coding assistant, Claude Code, using Claude models from Anthropic. I reviewed the code, ran it and the tests, and can explain it. Commits are authored under my own account and carry no AI trailers. This section is where AI use is disclosed. A fact about process: PRs #84 and #85 were merged before their Code0 review. `docs/walkthrough-notes.md` is in my own words.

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
