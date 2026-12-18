# Code0 evidence log

**Rules:** fill in as you work, not at the end. Capture the **baseline before** using Code0. Real numbers only; if something is unmeasured, write "not measured". Attach screenshots under `docs/evidence/img/` and reference them. Any non-Code0 AI use must be declared in the section at the bottom.

## E0 — Setup and constraints
| Item | Value |
|---|---|
| Date installed / version | |
| Account/org sign-in worked? Notes | |
| Backend used (OpenRouter free / CLI name+version) | |
| Daily limit behaviour observed | |
| Index freshness notes (default branch/committed code) | |
| Session Usage day-0 screenshot | |

## Session Usage snapshots (Code0 → Session Usage)
| Date | Tokens | Prompts | Tool calls | Working time | Screenshot |
|---|---|---|---|---|---|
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
**Context (milestone):**
**Prompt used (paste):**
**Plan produced:** tasks ___ · subtasks ___ · open questions ___ (screenshot: )
**Open questions that changed the design:** (list each + the decision / ADR link)
**Tasks I edited or rejected, and why:**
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
| | | | | | | | | |
| **Total** | | | | | | | | |
**Finding ledger (one row per finding):**
| PR | Finding | Category (bug / test gap / doc mismatch / style / noise) | Already found by me? | Verdict | Reproduced how | Outcome |
|---|---|---|---|---|---|---|
| | | | | | | |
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
