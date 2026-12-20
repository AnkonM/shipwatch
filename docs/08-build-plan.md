# 08 — Build plan

Total effort ≈ **22 focused hours** across 7 milestones; aim to finish in ~48 hours of the 72 so there is buffer. Each task is one commit whose subject is its Conventional Commit title, which Code0's Plans and Tasks can reuse verbatim. Up to M2 each task was also its own PR; from M3 a PR holds a group of 2–3 related tasks, and the groups are listed in each milestone's plan. Task IDs are issue titles.

**Order principle:** pure domain first (cheap to test, biggest correctness payoff) → ingest → reads → UI → hardening → docs. At every milestone end, `main` is green and demoable.

## Day 0 checklist (before M0)
- [ ] Re-read the original assignment and reconcile `docs/00` with it (summarised there, owner re-check pending)
- [x] Create GitHub repo `shipwatch` (public), add LICENSE, protect `main`
- [x] Create milestones M0–M6 and issues T0.1–T6.4
- [x] Code0 preflight (docs/07)

## M0 — Foundation (≈1.5 h)
| ID | Task (commit subject) | Acceptance |
|---|---|---|
| T0.1 | `chore: scaffold npm workspaces with strict TypeScript` | `server`, `client`, `shared` build; `.nvmrc`, `.editorconfig`, `.gitignore`, `.env.example` (every var from docs/02), ESLint+Prettier configured |
| T0.2 | `ci: add verify workflow, commit check, dependabot and PR template` | CI green on a trivial test; actions pinned to SHAs; `check-commits.sh` works |
| T0.3 | `build: add Dockerfile, compose and health endpoint` | `docker compose up` → `/api/v1/health` ok |
| T0.4 | `docs: add AGENTS.md and planning docs` | pushed to `main` (Code Graph indexes it) |
| T0.5 | `chore: Code0 preflight` (no code; evidence entry E0) | custom agent created; baseline Session Usage screenshot |

## M1 — Domain core, TDD (≈3 h) — *Use 1 plan; Use 2 at the end*
| ID | Task | Acceptance |
|---|---|---|
| T1.1 | `feat(domain): order environments and adjacent pairs` | docs/04 §1 table green |
| T1.2 | `feat(domain): derive timeline and live state from deployment facts` | §2 table incl. permutation property + known-limitation test |
| T1.3 | `feat(domain): assess age and ahead-by levels` | §3 |
| T1.4 | `feat(domain): extract PR numbers and summarize compare results` | §4 |
| T1.5 | `feat(domain): decide commit containment from compare status` | §5 |
| T1.6 | `feat(domain): rank suspect changes with documented scoring` | §6 |
| T1.7 | `test(domain): add mutation baseline and Test Writer edge cases` | S0/S1 recorded (Use 2) |
| T1.8 | `feat(domain): build changelog markdown from pending commits` *(Should)* | §7 |
**Gate:** domain coverage ≥95/90, lint/typecheck clean.

## M2 — Contract, config, ingest (≈3 h) — *Use 1 plan*
| ID | Task | Acceptance |
|---|---|---|
| T2.1 | `feat(shared): define API schemas with zod` | schemas for ingest + all responses in docs/03 |
| T2.2 | `feat(server): validate configuration at boot` | invalid env → process exits with clear message; unit tests |
| T2.3 | `feat(server): add deployments repository with indexes` | unique key violation → typed error; repo tests |
| T2.4 | `feat(server): add API keys with hashed storage and CLI` | `key:create` prints once; timing-safe compare; revoke works |
| T2.5 | `feat(server): add POST /deployments with validation and idempotency` | integration matrix (docs/05 "Ingest") green |
| T2.6 | `feat(server): add error mapping, request ids, logging and ready probe` | standard error shape; request ids; key redacted, never in logs; ready probe |
**Gate:** ingest matrix green; concurrent duplicate test passes.

## M3 — Reads and GitHub (≈4 h)
| ID | Task | Acceptance |
|---|---|---|
| T3.1 | `feat(server): add GitHub gateway with typed errors and retry` | adapter fixtures green (docs/05) |
| T3.2 | `feat(server): cache compare results by sha pair` | cache hit avoids gateway; errors not cached |
| T3.3 | `feat(server): add GET /overview with graceful degradation` | matrix incl. GitHub failure → 200 + `unavailable` |
| T3.4 | `feat(server): add service detail and timeline endpoints` | pending ≤50, truncation flag, pagination |
| T3.5 | `feat(server): add commit/PR lookup endpoint` | matrix incl. short SHA, not_merged, 502 |
| T3.6 | `feat(server): add changes endpoint` | window/boundary/filters matrix |
| T3.7 | `test(server): enforce response contracts with shared schemas` | `expectContract` on every 2xx |
| T3.8 | `feat(scripts): seed demo data from a public repository` | `npm run seed` yields grid with ahead/rollback/failed examples |
**Gate:** `curl` the API against seeded data and see sensible JSON. Server coverage ≥85.

## M4 — UI (≈5 h)
| ID | Task | Acceptance |
|---|---|---|
| T4.1 | `feat(client): scaffold app shell, typed api client and query setup` | schema-parsed responses; error boundary; the server serves the built client (`client/dist`, index.html fallback) |
| T4.2 | `feat(client): add environment grid with status badges` | live/never/failed/stale cells; text+icon badges |
| T4.3 | `feat(client): add service page with pending changes and timeline` | PR links, truncation note, rollback marks |
| T4.4 | `feat(client): add commit and PR lookup bar` | yes/no/unknown/not-merged states |
| T4.5 | `feat(client): add what-changed page` | time input, ranked suspects, empty state |
| T4.6 | `feat(client): handle loading, empty and error states accessibly` | keyboard reachable, labelled inputs, no colour-only meaning |
| T4.7 | `test(client): cover cells, badges, lookup and changes page` | client coverage ≥70 |
**Gate:** the three questions answerable in ≤10 s each from seeded data.

## M5 — Hardening and delivery (≈3 h) — *Use 3*
| ID | Task | Acceptance |
|---|---|---|
| T5.1 | `feat(server): add helmet, body limit and rate limiting` | 413/429 tests green |
| T5.2 | `build: finalise non-root image and compose healthchecks` | image runs as `node`; healthy in compose |
| T5.3 | `ci: add compose smoke test using the shipped CI snippet` | `npm run smoke` green locally and in CI |
| T5.4 | `fix(security): address confirmed Security Reviewer findings` | each confirmed finding has a regression test (Use 3 ledger) |
| T5.5 | `docs: add report-deploy snippet and mutation instructions` | README snippet runs against local instance |
| T5.6 | `ci: enforce coverage thresholds` | gates from docs/05 fail the build when broken |

## M6 — Documentation and evidence (≈2 h)
| ID | Task | Acceptance |
|---|---|---|
| T6.1 | `docs: write README with architecture, screenshots and demo` | per docs/09 |
| T6.2 | `docs: add AI development experience from evidence log` | 4 uses (+ optional) complete, honest "didn't help" section |
| T6.3 | `docs: record limitations, trade-offs and next steps` | matches docs/01 limitations |
| T6.4 | `docs: add walkthrough notes and finalise ADRs` | written by hand; docs match code (Use 5 optional) |
| T6.5 | `chore: tag v1.0.0` | release notes published |

## Suggested rhythm
| Block | Content |
|---|---|
| Day 1 | M0, M1, M2 |
| Day 2 | M3, M4 |
| Day 3 (morning) | M5, M6, final run-through on a clean clone, submit |

## Cut line (drop in this order)
1. Changelog (T1.8) · README badge · optional Use 5
2. Mutation in favour of the manual sample (if Stryker misbehaves)
3. `commitCount` enrichment on suspects
4. Timeline pagination UI (keep API)
5. Client coverage gate → report only
**Never cut:** ingest idempotency, graceful degradation, contract tests, README + limitations, the four Code0 evidence entries.

## Final run-through (before submitting)
Fresh clone → follow the README exactly → `docker compose up --build` → seed → click through the three questions → run the CI snippet → confirm CI green on `main` → confirm repo is public → confirm no secrets in history → confirm README links work → confirm evidence log has real numbers.

## Risks to watch
| Risk | Signal | Response |
|---|---|---|
| GitHub rate limit | 403s in dev | Use token; rely on cache; seed fewer repos |
| Stryker+Vitest trouble | runner errors | Manual mutation sample (docs/05) |
| Code0 limits/sign-in | usage errors | Reorder uses; reserve requests; contact Frigga early |
| Time slip | milestone >30% over | Apply cut line |
