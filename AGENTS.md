# AGENTS.md — Shipwatch

Read this file first, then only the docs your task needs (index at the bottom). Humans and coding agents (Code0 and other AI coding tools) follow the same rules.

## What this is
Shipwatch shows which version of each service is live in each environment, what is waiting to ship, and what changed just before an incident. CI pushes deploy events to it; the server asks GitHub's compare API what sits between two commits. MERN + TypeScript monorepo, one container in production.

## Repo map
```
server/    Express API
  src/domain/        PURE logic (no I/O). Most tests live here.
  src/services/      Use-cases: orchestrate repositories + gateways + domain
  src/repositories/  Mongo access (Mongoose), behind interfaces
  src/gateways/      GitHub client, behind an interface
  src/http/          Routes, middleware, error mapping
  src/cli/           key:create, key:list, key:revoke, seed
client/    React + Vite UI (read-only)
shared/    zod schemas = the API contract (types inferred from them)
scripts/   report-deploy.sh, smoke.sh, check-commits.sh
docs/      Specs, ADRs, evidence log
```

## Commands (run from repo root)
| Command | Purpose |
|---|---|
| `npm run dev` | server (8080) + client (5173, proxies /api) |
| `npm run lint` / `npm run typecheck` | ESLint+Prettier check / `tsc -b` |
| `npm test` | unit + integration, all workspaces |
| `npm run test:unit` / `npm run test:int` | fast loop / API tests with real Mongo |
| `npm run test:coverage` | enforces coverage gates (docs/05) |
| `npm run mutate` | Stryker on `server/src/domain` (slow, run on demand) |
| `npm run seed -- --repo owner/name --yes` | realistic demo data from a real public repo (prints the target and refuses without `--yes`) |
| `npm run key:create -- --label ci` | prints an ingest API key once |
| `npm run key:list` | lists API keys (id, label, prefix, status), never the key |
| `npm run smoke` | docker compose end-to-end check |

## Architecture rules (non-negotiable)
1. **Layering:** `http → services → domain`. Services reach Mongo and GitHub only through interfaces. `domain/` imports nothing from express, mongoose, octokit, react, or Node I/O.
2. **Pure domain:** no `Date.now()`, no randomness, no I/O in `domain/`. Time comes in as a parameter.
3. **Ingest never calls GitHub.** A GitHub outage must never lose a deploy event.
4. **Reads degrade gracefully.** If GitHub fails, return the data we have with `state: "unavailable"` for diff fields. Never 500 the whole overview.
5. **Store facts, derive state.** Deployment events are immutable. Rollback/redeploy/live state are computed on read (ADR-0002).
6. **Contract first:** change `shared/` → server → client → `docs/03` in the same PR.
7. **No new dependency** without a one-line justification in the PR description. Prefer the standard library.
8. **Comments explain why, not what.** Name things so the what is obvious.

## Testing rules (details in docs/05)
- Write the test first for anything in `domain/`. Table-driven where there are many cases.
- One behaviour per test. Names read as sentences: `it("treats a repeat of an earlier sha as a rollback")`.
- No real network in tests. GitHub is faked via the gateway interface or recorded fixtures.
- Integration tests use real Mongo (memory server locally, service container in CI).
- Never weaken or delete a test to make CI pass. If a test is wrong, fix it and say why in the commit body.

## Git and PR rules
- Branch from `main` (naming in CONTRIBUTING.md). Small PRs: up to M2, one build-plan task each; from M3, one PR per group of 2–3 related tasks in a milestone, with one commit per task.
- **Conventional Commits** for every commit: `type(scope): imperative summary` (≤72 chars). Types: feat fix docs test refactor chore ci build perf. Enforced by `scripts/check-commits.sh` in CI.
- PRs are merged with a **merge commit** (keeps atomic task commits, adds "Merge pull request #N", which Shipwatch itself parses).
- Never commit secrets, `.env`, or real tokens. `.env.example` only.
- CI must be green before merge. Fill in the PR template.

## Security rules
- API keys: store only a SHA-256 hash, compare with `crypto.timingSafeEqual`, never log them (pino `redact`).
- Validate every input at the edge with zod. Reject unknown fields on ingest.
- Error responses never include stack traces or internal messages.
- Container runs as non-root. No secrets baked into images.

## Definition of done (every task)
- [ ] Acceptance criteria in `docs/01-prd.md` / `docs/08-build-plan.md` met
- [ ] Tests added/updated and passing; coverage gates hold
- [ ] `npm run lint && npm run typecheck` clean
- [ ] Docs updated if behaviour, API, config, or architecture changed
- [ ] Conventional Commit messages; PR template completed
- [ ] Anything surprising recorded in an ADR or the PR description

## Ask before you…
Add a dependency · change the API contract · change a data-model index · weaken a gate · touch CI permissions.

## Code0 notes (this project is built with Frigga's Code0)
- Code0 indexes committed code on the default branch. Push to `main` early and often so the Code Graph is current.
- When Code0's Plans and Tasks commit on task completion, **task titles must already be Conventional Commit subjects.**
- Usage points and evidence rules: `docs/07-code0-usage-plan.md`. Log evidence as you go in `docs/evidence/code0-evidence-log.md`. Never invent numbers.

## Doc index
| File | Read when |
|---|---|
| docs/00-assignment-and-priorities.md | You need to know what is graded |
| docs/01-prd.md | Scope, user stories, acceptance criteria |
| docs/02-architecture.md | Layers, flows, config, resilience |
| docs/03-data-model-and-api.md | Schemas, indexes, endpoints, errors |
| docs/04-domain-logic.md | Pure-function specs + test tables |
| docs/05-testing-strategy.md | What to test where, gates, fixtures |
| docs/06-devops.md | Docker, CI, Dependabot, git workflow |
| docs/07-code0-usage-plan.md | The 4 Code0 usage points + evidence |
| docs/08-build-plan.md | Milestones, tasks, order, cut line |
| docs/09-readme-outline.md | Final README structure |
| docs/adr/ | Why decisions were made |
