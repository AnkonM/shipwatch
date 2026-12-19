# Code0 evidence log

**Rules:** fill in as you work, not at the end. Capture the **baseline before** using Code0. Real numbers only; if something is unmeasured, write "not measured". Attach screenshots under `docs/evidence/img/` and reference them. Any non-Code0 AI use must be declared in the section at the bottom.

## E0 — Setup and constraints
| Item | Value |
|---|---|
| Date installed / version | 2026-12-19 (as reported) · Code0 2.3.5 |
| Account/org sign-in worked? Notes | Yes |
| Backend used (OpenRouter free / CLI name+version) | A supported CLI backend, not OpenRouter (named in the README "AI development experience" section) |
| Daily limit behaviour observed | Not hit yet |
| Index freshness notes (default branch/committed code) | Files panel showed `shipwatch · 54 indexed`; Graph is linear (one line of history) so far |
| Session Usage day-0 screenshot | `img/e0-session-usage-day0.png` (cropped to the Files and Session Usage panels), captured 2026-12-18 20:50 CET. **Not a zero baseline:** it was taken after two earlier Code0 runs (PR Reviewer on #46: 8.5k tokens; Spec Keeper brief on #47: 7.0k tokens) and shows 19k tokens over 7 days |

## Session Usage snapshots (Code0 → Session Usage)
| Date | Tokens | Prompts | Tool calls | Working time | Screenshot |
|---|---|---|---|---|---|
| 2026-12-18 | 19k (7-day total, all today) | not shown | not shown | not shown | `img/e0-session-usage-day0.png` |
| | | | | | |

## Time log (estimate from docs/08 vs actual)
| Milestone | Estimated h | Actual h | Notes |
|---|---|---|---|
| M0 | 1.5 | | |
| M1 | 3 | | |
| M2 | 3 | | |
| M3 | 4 | | |
| M4 | 5 | | |
| M5 | 3 | | |
| M6 | 2 | | |

---

## Use 1 — Planned mode → Plans and Tasks
### M1 — Domain core
**Context (milestone):** M1, run in Planned mode before any M1 code existed. Plan file: `~/.code0/plans/m1-domain-core-tdd.md` (local).
**Prompt used (paste):** the docs/07 Use 1 prompt, milestone M1. (Code0 noted the milestone number was left blank in the prompt and inferred M1.)
**Plan produced:** tasks 9 · subtasks 29 · open questions 10 (screenshot: not captured)
**What the plan got right:** same task titles and order as docs/08 (all ≤72 characters); test-first subtasks per docs/04 table; permutation property test, id tie-break and the A,B,A,B known-limitation test; deep-freeze helper for invariant 4; Stryker fallback to the manual sample; a non-destructive command allowlist.
**Open questions that changed the design:** (decisions recorded in docs/04 in the PR of the task they affect)
1. Domain types location → plain TypeScript types in `shared/src/domain.ts` (API-facing) per ADR-0003; domain-only inputs (`CompareResult`, `RawCommit`, suspect candidates) in `server/src/domain/types.ts`. Code0's default (all in `server/src/domain/types.ts`) rejected: it contradicts docs/04 ("from shared/") and ADR-0003.
2. `sha.ts` placement → folded into T1.4 (decided before the plan); Code0's extra task T1.0 rejected.
3. Compare input shape → accepted Code0's default: minimal `CompareResult`/`RawCommit` from the docs/02 port and `comparecache` fields; cfg is `{ warn, stale }`.
4. Title truncation → **changed the design:** 120 characters total including the `…` (119 + `…`).
5. PR number order → **changed the design:** by position in the first line, across both patterns.
6. Suspect details → **changed the design:** sort on the raw score; `minutesBefore` rounded to the nearest integer (docs/03 example shows an integer); `commitCount` stays out of the domain (service adds it, docs/03).
7. Changelog format → **changed the design:** `## Features`, `## Fixes`, `## Other` in that order, empty groups omitted, `type(scope)!:` prefix stripped in every group.
8. Coverage gate → Code0's default (no gate until T5.6) rejected: the domain gate (95/90) is added in M1, as docs/08's M1 gate requires; adding a gate, not weakening one.
9. Stryker dependency → already pre-approved (docs/05 Tooling, docs/02 Tech choices).
10. Test Writer review → yes: proposals are reviewed and added by hand, never auto-merged.
**Tasks I edited or rejected, and why:** T1.0 rejected (see 1–2). The per-task commit step "with the Co-authored-by trailers" rejected: the repo's commit check rejects that footer (CONTRIBUTING.md), so every Code0 commit would fail CI. Allowlist accepted; it would not have allowed the `.dockerignore`/build fixes or rebases, which this milestone did not need.
**Independent verification:** (tests run, diffs read, ordering/layering check, commit-check result)
| Metric | Value |
|---|---|
| Code0 commits created | |
| Commit subjects passing `check-commits.sh` unedited | |
| Estimated vs actual hours for the milestone | |
| Defects found in Code0-produced code during my review | |
**Outcome (plain words):**

## Use 2 — Test Writer + mutation testing
**Method:** Stryker (version ___) / manual mutation sample (say which and why)
| File | Mutation score S0 (mine) | S1 (after Code0 tests) | Surviving mutants killed | Tests proposed | Accepted | Edited | Rejected |
|---|---|---|---|---|---|---|---|
| envOrder | | | | | | | |
| timeline | | | | | | | |
| staleness | | | | | | | |
| pending | | | | | | | |
| containment | | | | | | | |
| suspects | | | | | | | |
| **Total** | | | | | | | |
Coverage before → after (domain): ___ → ___
**Rejected tests and reasons:**
**Bugs found in my implementation (and by whom: me / Test Writer / Bug Hunter):**
**Independent verification:** (each accepted test killed a mutant or protects a documented edge — how confirmed)
**Outcome:**

## Use 3 — Security Reviewer
**Canary list (sealed before running; planted flaws a–f):**
| # | Planted flaw | Found by Security Reviewer? | Severity given | Notes |
|---|---|---|---|---|
| a | raw key compared with `===` | | | |
| b | error handler returns stack | | | |
| c | no body size limit | | | |
| d | api key not redacted in logs | | | |
| e | root container, `node:latest` | | | |
| f | `pull_request_target` + PR-head checkout | | | |
**Recall:** ___ / 6
**Findings ledger on `main`:**
| ID | Finding | Severity | How I verified | Verdict (confirmed / false positive / won't fix) | Reason | Fix commit | Regression test |
|---|---|---|---|---|---|---|---|
| | | | | | | | |
**Precision:** confirmed ___ / total ___ · **Unique to Code0 vs `npm audit`/other tools:** ___
**Outcome:**

## Use 4 — PR gate (PR Reviewer + 📐 Spec Keeper)
| PR | My notes (count) | PR Reviewer findings | Spec Keeper findings | Accepted | Rejected | Unique catches (not in my notes) | Doc mismatches | Minutes spent |
|---|---|---|---|---|---|---|---|---|
| #46 docs | none written | 10 | — | 7 (+2 handled elsewhere) | 1 | not measurable (no notes) | 7 | 1.2 (Code0 run: 1m13s, 8.5k tokens) |
| #47 T0.1 | none written | — | 6 (brief run by Code0 before the custom agent existed) | 5 (2 fixed, 3 deferred) | 0 (1 already handled) | not measurable (no notes) | 1 (ADR-0003 wording) | 1.5 (Code0 run: 1m32s, 7.0k tokens) |
| | | | | | | | | |
| **Total** | | | | | | | | |
**Finding ledger (one row per finding):**
| PR | Finding | Category (bug / test gap / doc mismatch / style / noise) | Already found by me? | Verdict | Reproduced how | Outcome |
|---|---|---|---|---|---|---|
| #46 | Recommended key `<runid>-<env>` drops a second service in the same run; `manual-<env>` outside GitHub Actions | doc mismatch (spec defect) | no notes | accepted | read docs/03 + docs/06; unique index is on `idempotencyKey` alone | fixed in #48 |
| #46 | Derived key uses receive time when `deployedAt` is absent, so retries are stored twice | doc mismatch (spec defect) | no notes | accepted | read docs/03 | fixed in #48 (script always sends `deployedAt`) |
| #46 | `recentByService(sinceDays)` shows a stable prod as "never deployed" | doc mismatch (spec defect) | no notes | accepted | read docs/02 + ADR-0002 | fixed in #48 (`latestSuccessByEnvironment`) |
| #46 | Allow `Co-authored-by:` because Code0 adds it | noise for this repo | no notes | rejected | — | conflicts with the no-attribution rule; Code0's own M1 plan later confirmed it adds the trailer |
| #46 | docs/06 commit regex differs from the real script | doc mismatch | no notes | accepted | compared docs/06 with `scripts/lint-commit-msg.sh` | fixed in #48 |
| #46 | AGENTS.md branch prefixes incomplete | doc mismatch | no notes | accepted | compared with CONTRIBUTING.md | fixed in #48 |
| #46 | `before=<ISO>` paging skips same-timestamp entries | doc mismatch (spec defect) | no notes | accepted | read docs/03 | fixed in #48 (cursor `deployedAt`+`id`) |
| #46 | "max 50 pending" doesn't say which 50 | doc mismatch | no notes | accepted | read docs/03 | fixed in #48 (oldest 50 + UI wording) |
| #46 | Placeholders left (docs/00 paste, "see provided file", key prefix) | style | no notes | partly accepted | read files | "provided file" fixed in #48; docs/00 paste still open |
| #46 | Dockerfile/CI sketch may not work as written | test gap | no notes | accepted | built the image in T0.3 | confirmed: runtime stage needed `client/package.json`; fixed in #50 |
| #46 | (quality of output) line references wrong, e.g. `docs/06:870` in a 131-line file | noise | — | — | counted file lines | logged as a limitation |
| #47 | Domain purity lint rule misses `fetch`, `process`, `performance`, `crypto`, `Date()`, dynamic `import()`, timers, `../../` imports | bug (tooling) | no notes | accepted | probe file: all 8 passed lint before, fail after | fixed in #47 |
| #47 | Branch did not contain #46 | process | no notes | accepted | `git log` | rebased before opening #47 |
| #47 | Grouped Dependabot titles may exceed 72 characters | bug (CI) | no notes | accepted | measured worst-case title: 82 characters | fixed in #49 (group renamed `minor`, worst case 72) |
| #47 | `test:coverage` enforces no gates yet | doc mismatch | no notes | accepted, deferred | read `vitest.config.ts` | domain gate added in M1, rest in T5.6 |
| #47 | `API_PREFIX` constant vs ADR-0003 "only schemas" | doc mismatch | no notes | accepted | read ADR-0003 | ADR wording widened in #48 |
| #47 | Dependency justifications needed in the PR | process | no notes | already handled | read PR body | — |
**Escaped defects after merge (if any):**
**Outcome:**

## Optional Use 5 — Functions / Code Graph truth-check
**Traces run:** `POST /deployments`, `GET /overview`
**Discrepancies between docs and code:** (list; fixed in commit ___) — or "none found"
**Layering check via Code Graph (domain imports no I/O):**
**Outcome:** (omit this use from the README if nothing real came out of it)

---

## Where Code0 did not help
(limits hit, wrong or noisy output, slowdowns, things that were faster by hand; be specific)

## Lessons
(what I'd do differently; where I'd use Code0 more or less)

## Other AI tools used (declare)
| Tool | What for | Where in the repo history |
|---|---|---|
| | | |
