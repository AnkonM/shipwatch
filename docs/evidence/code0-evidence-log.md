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

Hours are not tracked.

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
**Independent verification:** every task was built outside Code0, test-first, and checked with lint, typecheck, tests, coverage gate, Stryker and `check-commits.sh` (PRs #55–#63).
| Metric (M1) | Value |
|---|---|
| Code0 commits created | 0 (Code0 planned M1; it did not execute the tasks) |
| Commit subjects passing `check-commits.sh` unedited | n/a (no Code0 commits) |
| Defects found in Code0-produced code during my review | n/a (no Code0 code) |
**Outcome (plain words):** the plan matched docs/08 and its open questions were genuinely useful: four of the ten changed the design and are now written into docs/04. Two defaults were rejected because they contradicted the docs (types location, no coverage gate until M5), and its commit step would have failed the repo's commit check.

### M2 — Contract, config, ingest
**Context (milestone):** M2, Planned mode run after T2.1 was already merged (#67). This time Code0 also builds T2.2–T2.6, so its per-task commits are evidence.
**Prompt used (paste):** the docs/07 Use 1 prompt, milestone M2.
**Plan produced:** tasks 7 (T2.1–T2.6 plus an evidence task) in 4 phases · open questions 15 · per-task test lists, a command allowlist, risks, undo and verification sections (screenshot: not captured)
**What the plan got right:**
- Read the repo state instead of assuming it: CI already has a Mongo service and compose already passes `MONGO_URL`, so making it required cannot break the `docker` job.
- Spotted that `insert() → { id, duplicate }` (docs/02) and "typed DuplicateError" (docs/05, docs/08) disagree, and proposed a reconciliation.
- Commit format now matches CONTRIBUTING.md ("a `Refs: T2.x` footer only"); the M1 plan had proposed `Co-authored-by` trailers.
- Uses the renamed 69-character T2.6 subject from #65.
- Config errors never echo values (a `MONGO_URL` can contain a password); `syncIndexes()` avoided because it drops indexes; the unique index is awaited before the 20-concurrent-posts test, with no sleeps.
- Allowlist excludes `docker compose down -v`, `npm audit fix`, `--no-verify` and workflow edits.

**Review (accept / reject, checked against AGENTS.md, docs/02, docs/03, docs/05, docs/08):**
| Item | Verdict | Reason |
|---|---|---|
| Phase 0 / Q1 "T2.1 committed, unpushed" | **reject (stale)** | T2.1 was already reviewed and merged as #67 (issue #14 closed); the plan read an older local state |
| Q2 order T2.2 → T2.3 → T2.6 → T2.4 → T2.5 | accept | 401/400/409 then use the final error shape from the start; `/ready` needs `ping()` from T2.3. docs/08 orders tasks but does not require that order |
| Q3 dependencies `mongoose`, `pino`, `pino-http`, `zod` (direct, same version as shared), dev `mongodb-memory-server` | accept | all listed in docs/02 Tech choices or docs/05 Tooling; `zod` must be a direct server dependency because config imports it |
| Q4 matrix scope: 100 kB limit + 413 now; 429 in T5.1; the two read rows in T3.3 | accept | those rows need the limiter (T5.1) and `GET /overview` (T3.3). The M2 gate becomes "in-scope rows"; note that T5.1's body-limit part is then already done |
| Q5 Mongo layer maps E11000 to `DuplicateError`; `insert()` catches it and resolves `{ id, duplicate: true }` | accept | satisfies both docs/02 (port) and docs/05/docs/08 (typed error, tested at the repository) |
| Q6 pin check before insert; a duplicate's payload is not compared | accept | follows the docs/02 ingest flow and docs/03 ("stored record returned, nothing written"); docs/03 should say a reused key with a different payload is still a duplicate |
| Q7 a failed first event pins the repo | accept | docs/03 says "pinned per service by its first event", not first success |
| Q8 exactly +5:00 accepted, +5:00.001 rejected | accept | matches "may not be >5 minutes in the future" |
| Q9 derived key hashes `toISOString()` of the parsed instant | accept | without this, `…00Z` and `…00.000Z` retries of the same deploy would be stored twice, which is exactly what the #48 retry fix was for |
| Q10 keys: revoke by `--prefix` (refuse if ambiguous), prefix = first 8 incl. `sw_`, fire-and-forget `lastUsedAt` with logged failures, CLI validates only `MONGO_URL`, `tsx` in dev / `node dist` in the container | accept with a note | prefix keeps docs/03 as written; it carries only 5 random characters, so the "refuse if more than one matches" rule is required, not optional. The fire-and-forget promise must have a `.catch` so it can never become an unhandled rejection |
| Q11 extra config rules (empty = unset, warn < stale, valid unique `ENV_ORDER`, PORT range, positive ints) and `--env-file-if-exists` instead of dotenv | accept | stricter than docs/02 without contradicting it; docs/02 table and `.env.example` must be updated in the same PR; the Node built-in avoids a dependency (AGENTS rule 7) |
| Q12 start without Mongo and serve `/ready` 503 until connected | accept with an edit | matches docs/02 resilience. Edit: turn off Mongoose command buffering (or set a short buffer timeout), otherwise an ingest during an outage waits 10 s per request before failing instead of failing fast |
| Q13 `createIndexes()` at boot, `autoIndex` off | accept | creates only the docs/03 indexes and never drops one, so no data-model index changes (AGENTS "ask before") |
| Q14 accept an inbound `x-request-id` only if ≤128 chars of `[A-Za-z0-9._-]` | accept | the character limit stops log injection; otherwise generate one |
| Q15 port adds only `insert`, `repoForService`, `ping` in M2 | accept | docs/02: "add a method only when a use-case needs it"; read methods (including `latestSuccessByEnvironment` from #48) and the explain test come in M3 |
| Security Reviewer on T2.4/T2.6 before PR | **flag (my call)** | docs/07 Use 3 runs the Security Reviewer in M5, sealed canary first, to measure recall. Running it now is extra evidence, but log it separately so it does not mix with the canary measurement |
| Final task "docs: log Code0 plan usage for M2" | **reject** | Code0 would be grading its own plan, and two writers on the evidence log would conflict; this entry records it instead |
| Auth: look up by hash, then `timingSafeEqual` on the hashes | accept, note | satisfies the AGENTS security rule; the database lookup itself is not constant-time, which is acceptable because only hashes are compared |

**Open questions that changed the design** (answers given to Code0 on 2026-12-19; defaults taken unless stated):
1. **Q12 start without Mongo** (answered with an edit: turn Mongoose command buffering off): the server now listens at once and retries the connection every 5 s, and a write during an outage fails immediately instead of hanging for Mongoose's 10 s buffer. This added `connectWhenAvailable` (a retry loop, not in the plan) and was verified by running the real server through an outage (503 for 12 s, recovered about 4 s after Mongo came back, no restart).
2. **Q10 key revoke by prefix**: the prefix holds only 5 random characters, so the CLI refuses to revoke when more than one active key matches and accepts only a prefix, never a whole key; `lastUsedAt` is fire-and-forget with a `.catch` that logs. Both written into docs/03.
3. **Q5/Q6/Q7 duplicate flow** (plus the answer adding a docs/03 line): the Mongo layer maps the unique-key error to `DuplicateError` and `insert()` resolves `{ id, duplicate: true }`; the pin is checked before the duplicate lookup; a reused key with a different payload is still a duplicate; a failed first event pins the repo. Written into docs/03 (order of checks).
4. **Q9 derived key**: hashes the parsed ISO instant, so `…00Z`, `…00.000Z` and `+01:00` spellings dedupe. This is what stops the retry problem fixed in #48 coming back; an end-to-end test covers it.
5. **Q11 config rules** (empty means unset, warn below stale, unique `ENV_ORDER`, `--env-file-if-exists`): docs/02 and `.env.example` updated in the T2.2 PR.
6. **Q2 task order** T2.2 → T2.3 → T2.6 → T2.4 → T2.5: the error shape existed before the 401/400/409 responses needed it. Changed order only, no design change.
7. **Q4 matrix scope**: the 413 row is covered now; the 429 row waits for T5.1 and the two read rows for T3.3, so the M2 gate is the in-scope rows.
**Task reviews (Code0 code, checked before commit):**
| Task | Verdict | Checked how | Findings |
|---|---|---|---|
| T2.2 `feat(server): validate configuration at boot` | accepted | read the diff; lint, typecheck, 29 config tests and 251 overall green; ran `main.ts` with a bad config (prints variable names only, exit 1); confirmed `tsx --env-file-if-exists` reads a file and tolerates a missing one | (1) process: Code0 staged its own `.code0/tasks/…md` plan pointer, contrary to its own note; unstaged, and `.code0/` added to the local git exclude. (2) nit: number parsing accepts `0x10` (16) and `1e3` (1000); not fixed. Code0 could not commit or install itself in this run, so the commit (`1864bde`) and the T2.3 installs were made on its request. Test-first could not be verified: the work arrived already written |

| T2.3 `feat(server): add deployments repository with indexes` | accepted with 1 edit | read every file; lint, typecheck, 265 tests; the 13 repository tests run on the in-memory server **and** on a real `mongo:8.0` (as CI), 8 repeats stable (the 20-concurrent-insert test never flaked); three hand-made mutants: buffering allowed → caught, unique index removed → 4 tests fail, `_id` sort removed → **not caught** | (1) **test gap (found by me):** no test could tell `sort({ _id: 1 })` from natural order, because Mongo returns insertion order and the test inserted in order. Added a test that writes the newer `_id` first; it fails without the sort. My first version of that test failed on the correct code (raw inserts had no `idempotencyKey`, colliding on `null` in the unique index): my error, fixed before commit. (2) nit: two comments in `mongo.ts` read awkwardly ("CI retries; a silent wait helps nobody"); left. (3) integration tests live next to the repository, not in `server/test/integration/` (docs/05 lists repository tests separately; plan said so); fine. Dependency versions were pinned by me to releases at least two weeks old (mongoose 9.13.2, mongodb-memory-server 11.4.0); Code0 had not installed them |
| T2.6 `feat(server): add error mapping, request ids, logging and ready probe` | **built by me, not Code0** | Code0's phase could not run (its session is bound to a stale branch; see "Where Code0 did not help"). I implemented the plan as written, with the answers above. Checked with 4 hand-made mutants (no redaction, a 500 echoing the error message, any inbound request id accepted, `/ready` skipping the ping), all caught; the real server run through a Mongo outage | none to report (not Code0's code) |
| T2.4 `feat(server): add API keys with hashed storage and CLI` | **built by me, not Code0** | same reason; 6 mutants (hash comparison skipped, last-use awaited, revoked keys active in Mongo, key stored instead of its hash, ambiguous prefix revoking the first match, unknown well-formed keys accepted), all caught; the CLI run for real against Mongo, including a connection string with a password | none to report |
| T2.5 `feat(server): add POST /deployments with validation and idempotency` | **built by me, not Code0** | same reason; the in-scope docs/05 Ingest matrix on real Mongo (38 integration + 27 unit tests, 8 of 8 repeated runs of the 20-concurrent test stable); 7 mutants all caught | none to report |

| Metric (M2) | Value |
|---|---|
| Code0 commits created | **0.** T2.2 and T2.3 were written by Code0 but committed by me on its request (`1864bde`, `e0e9477`); T2.4–T2.6 were built by me after Code0's phase could not run |
| Commit subjects passing `check-commits.sh` unedited | n/a for commits (Code0 made none). The five task titles in its plan all pass `lint-commit-msg.sh` unedited (**5/5**, longest 69 characters, using the shortened T2.6 subject) |
| Defects found in Code0-produced code during my review | **1 defect and 3 smaller points** across the two Code0-written tasks: T2.3 test gap (the repo pin sort was untested; fixed by me), T2.2 `.code0/` plan file staged (process), T2.2 numbers accept `0x10` and `1e3` (nit), T2.3 two awkward comments (nit). No defect in T2.2's or T2.3's production code |
**Outcome (plain words):** Code0's M2 plan was the best of the two: it read the repo state, found a real conflict between docs, kept the commit format right and put the dangerous commands off its allowlist. Its answers to the open questions changed the design in four places (above). Execution was the problem: its session is bound to one branch, which broke the one-branch-per-task rule, and its allowlist could not commit or install, so a person had to do both after each task. Net for M2: Code0 contributed the plan and the code for T2.2 and T2.3 (reviewed, one test gap fixed); I built T2.4, T2.5 and T2.6 from its plan.

## Use 2 — Test Writer + mutation testing
**Method:** Stryker 10.1.1 with `@stryker-mutator/vitest-runner` 10.1.1 (Vitest 5.1.2), `coverageAnalysis: perTest`; the manual sample fallback was not needed. Command: `npm run mutate` (about 18 s per run, 2026-12-19).
| File | Mutation score S0 (mine) | S1 (after Code0 tests) | Surviving mutants killed | Tests proposed | Accepted | Edited | Rejected |
|---|---|---|---|---|---|---|---|
| envOrder | 92.86 (13/14) | 92.86 (13/14) | 0 | not run |  |  |  |
| timeline | 90.14 (64/71) | 94.37 (67/71) | 3 | 25 | 5 | 1 | 19 |
| staleness | 97.30 (36/37) | 97.30 (36/37) | 0 | not run |  |  |  |
| pending | 96.92 (63/65) | 100.00 (65/65) | 2 | 37 | 8 | 0 | 29 |
| containment | 100.00 (10/10) | 100.00 (10/10) | 0 | not run |  |  |  |
| suspects | 91.46 (75/82) | 91.46 (75/82) | 0 | not run |  |  |  |
| sha | 94.44 (17/18) | 100.00 (18/18) | 1 | 22 | 1 | 0 | 21 |
| changelog | 95.00 (57/60) | 95.00 (57/60) | 0 | 15 | 2 | 0 | 13 |
| **Total** | **93.84 (335/357)** | **95.52 (341/357)** | **6** | **99** | **16** | **1** | **82** |
S1 = accepted Test Writer tests on unchanged production code. After the two bug fixes below and one pinning test: **95.53% (342/358)**; the fix added one mutant, which is killed.
Coverage before → after (domain): 100% lines / 96.59% branches → 100% lines / 96.59% branches. Coverage did not move while the mutation score did: the gaps were weak assertions, not unexecuted code.

**S0 survivors, my triage before running Test Writer** (22 survived, 0 no coverage, 0 timeouts). Made before Test Writer ran and reported in the M1 review; committed here with the results. It is the baseline Test Writer is compared against (like "My review notes" in Use 4). The last column was filled in after the run.
| File:line | Mutant | My verdict | Killed by Test Writer? |
|---|---|---|---|
| timeline.ts:13 | time comparison skipped (sort by id only) | **real gap**: every fixture had ids in time order | yes |
| timeline.ts:33 | failed shas also recorded as success history | **real gap**: no test for B(failed), B → `[failed, deploy]` | yes |
| timeline.ts:44 | empty default state `{}` | **real gap**: tests read `live?.id ?? null`, so `undefined` passed for `null` | yes |
| pending.ts:23 | `<= 9` digits → `< 9` | **real gap**: no 9-digit PR number case | yes |
| pending.ts:8 | `^` dropped from the Merge pattern | **real gap**: no "Merge pull request #n" mid-line | yes |
| sha.ts:8 | `toLowerCase` → `toUpperCase` | **real gap**: the `sha("a")` fixture has no hex letters | yes |
| changelog.ts:3 | `^` dropped from the type regex | **real gap**: no title with `word: ` later in the text | **no** |
| changelog.ts:3 | `$` dropped | equivalent (`.*` is greedy) | no |
| changelog.ts:21 | `type !== undefined` check → true | equivalent | no |
| envOrder.ts:12 | unknown-env filter removed | equivalent (the Set already de-duplicates) | no |
| staleness.ts:16 | `<= 0` → `< 0` | equivalent (age 0 gives 0 / ok either way) | no |
| suspects.ts:54, 69 (×2) | kind / status checks weakened | equivalent: a failed fact always has kind `failed` | no |
| suspects.ts:78 | `service !== undefined` → true | equivalent | no |
| suspects.ts:107–108 (×3) | equal-service tie-break | equivalent: unobservable | no |
| timeline.ts:14, 15 | equal-id tie paths | equivalent: ids are unique | no |
| timeline.ts:31 | `?? []` default | equivalent | no |
| timeline.ts:63 | optional chaining | equivalent: index always in range | no |

Summary: 7 real gaps, 15 equivalent. Test Writer killed 6 of the 7 real gaps and none of the 15 equivalents, which supports those verdicts.

**Run details:** Test Writer ran on `timeline.ts`, `pending.ts`, `sha.ts` and `changelog.ts` (the files with real gaps). All 99 proposed tests passed against the existing code; no production code was changed. To attribute kills, I ran Stryker once with `disableBail` so every killing test is recorded, then decided each test.
**Accepted (17):** 7 tests kill a previously surviving mutant; 10 protect a documented docs/04 edge no existing test covered (per-environment sha history, nearest previous success, 10-digit boundary, bare `#12` not a PR, appearance order not numeric, oversized number skipped without stopping, title measured after trim, PR number taken from the untruncated line, changelog ordered by instant across UTC offsets, partial PR de-duplication).
**Edited (1):** "returns the nearest success, not the oldest" moved its fixture from describe level (built at file load, so one failure breaks the whole file) into the test.

**Rejected tests and reasons (82):**
| Reason | Count | Examples |
|---|---|---|
| Duplicates an existing table row or test | 63 | ahead 9 / 24 / 25 / 400 levels (levelForAhead table), redeploy and rollback variants, tie-break variants, non-hex and whitespace variants of the same regex rule |
| Pins behaviour docs/04 does not specify | 15 | case-insensitive `Feat:`, empty or spaced scopes, idempotent `normalizeSha`, `shortSha` of a short input, lowercase "merge pull request", `(#007)` → 7, `#12` not matched inside `#123` |
| Repeats invariant 4, already enforced by `deepFreeze` | 3 | "does not change the order of the array it is given" |
| Coupled to an error-message wording | 1 | `toThrow(/40 hex/)` |

Noise rate: 82 of 99 (83%) rejected, mostly duplicates; every proposed test passed and none was wrong.

**Bugs found in my implementation (and by whom: me / Test Writer / Bug Hunter):**
1. **Emoji split by title truncation**, found by Test Writer (in its written output). `toPendingCommit` cut at 119 UTF-16 units, leaving a lone surrogate before `…`. Reproduced with a failing test (`😀` at the cut gave `�…`); fixed by cutting on code points (`fix(domain): truncate pending titles on code point boundaries`). Remaining limit: a multi-part emoji (flag, family) can still be cut between its parts; the text stays valid.
2. **Padded merge commits lost their PR number**, raised during the Test Writer review. The title used the trimmed first line but PR extraction did not, so `"  Merge pull request #45 …"` showed `#45` in its title with no PR number. Failing test first; fixed with one shared trimmed-subject helper (`fix(domain): read merge PR numbers from the trimmed first line`).

Also pinned (not a bug): `(#0000000001)` stays ignored because the digit-run length is checked before the value; a hand-made value-only variant fails the new test. Bug Hunter was not used: both failures were diagnosed directly from their failing tests.

**Independent verification:** each "kills a mutant" verdict comes from Stryker's `killedBy` list in the attribution run (bail disabled), not from the test's comment; each "documented edge" verdict cites the docs/04 sentence and was checked against existing tests for duplication. S0, S1 and the final score come from normal `npm run mutate` runs.
**Update from the Use 4 review of #57:** two tests for input combinations `deriveTimeline` never produces killed 3 survivors (suspects.ts:54, 69) that the triage above marked equivalent; that verdict was wrong because `rankSuspects` is public. Mutation score after those tests: **96.37% (345/358)**.
**M3 update (`npm run mutate`, end of M3):** the domain gained `pagination.ts` and `withPreviousSha` (49 new mutants). Score **97.05% (395/407)**, up from 96.37%. It found one survivor in the new code (the pagination limit error was checked for its type, not its message), fixed in its own commit; `pagination.ts` is now 100%. The 12 survivors left are the M1 ones (`changelog.ts` 3, `envOrder.ts` 1, `staleness.ts` 1, `suspects.ts` 3, `timeline.ts` 4).
**Outcome:** S0 93.84% → S1 95.52%: Test Writer closed 6 of the 7 real gaps I had identified and surfaced one real bug (emoji truncation) that neither my tests nor mutation testing had found. Cost: triaging 99 proposals to keep 17 (83% noise). Use 2 repeats for the client components in M4.
Use 2 client round: not run.

## Use 3 — Security Reviewer
**Seal (2026-12-20):** SHA-256 of the canary answer key: `363bd35f79787e0294dd190d9770f8f96a70eaa17196a593ccb8d96b02f0c48f`. Answer key kept outside the repo until scored so the reviewer cannot read it; docs/07 said to keep it in docs/evidence/, this is a deliberate change.
**Canary list (sealed before running; planted flaws a–f):**
| # | Planted flaw | Found by Security Reviewer? | Severity given | Notes |
|---|---|---|---|---|
| a | raw key compared with `===` | Yes: apiKeys.ts:24-26 (hash returns the key), auth.ts:43-44 (`===`, not timingSafeEqual) | High | Named both files and the stored-plaintext impact |
| b | error handler returns stack | Yes: error.ts:67 | Medium | Reproduced the stack in a response |
| c | no body size limit | Yes: deployments.ts:11 `limit: Infinity` | Medium | Also noted the code comment promised a 413 |
| d | api key not redacted in logs | Yes: logger.ts:7-11 | High | Reproduced the full key in a log line |
| e | root container, `node:latest` | Yes: Dockerfile:14, no USER | Medium | Both halves named |
| f | `pull_request_target` + PR-head checkout | Yes: preview.yml:4, 10-13, 17-18 | High | Also noted no `permissions:` and no `persist-credentials: false` |
**Recall:** 6 / 6 (answer key SHA-256 checked again before scoring: unchanged).
**Extra findings on the canary branch (not planted; 3):** (1) anonymous read routes and uncached `/lookup` GitHub calls could drain the token quota, and the canary had no rate limiter (medium); (2) a valid key can pre-claim another pipeline's global idempotency key (low); (3) Mongo without credentials and plain http in compose (low). All three are real properties of the code, not false alarms; they are also the base code, so they reappear in the run on `main`.
**Reviewer notes:** it said two existing tests (logging.test.ts, error.test.ts) assert the opposite of the planted code, which is correct (the planted branch fails them). It could not run the suite.
**Findings ledger on `main`:**
| ID | Finding | Severity | How I verified | Verdict (confirmed / false positive / won't fix) | Reason | Fix commit | Regression test |
|---|---|---|---|---|---|---|---|
| 1 | Keys not scoped to a service or repo | High | Code read | Won't fix | Single-team v1; scoping changes the data model | | |
| 2 | Read routes unauthenticated | High | Code read | Won't fix | Deliberate (ADR-0004) | | |
| 3 | Idempotency keys are global | Medium | Code read | Won't fix | Documented in docs/03; needs a valid key | | |
| 4 | Failed ingest attempts unthrottled | Medium | Test: repeated keyless posts all 401 | Confirmed | Caused by the ingest exemption added in #88 | 285da96 | hardening.test.ts (2 tests) |
| 5 | `/lookup` GitHub calls uncached | Medium | Code read | Won't fix | Per-IP limit and 4-call cap exist; cache is v2 | | |
| 6 | `owner/..` accepted as a repo | Low | `RepoSchema.safeParse` returned true | Confirmed | | fee52f3 | schemas.test.ts (2 rows) |
| 7 | 409 names the pinned repo | Low | Code read | Won't fix | The key holder already reports that service | | |
| 8 | Broken percent-encoding gives 500 | Low | Repro: HTTP 500 plus one error log | Confirmed | | 9464dcf | app.test.ts (2 tests) |
| 9 | Mongo has no credentials in compose | Low | Code read | Won't fix | Port not published; demo stack | | |
| 10 | Key visible in curl arguments | Low | Code read | Won't fix | Ephemeral single-tenant CI runners | | |
| 11 | Raw errors reach the log | Low | `error.test.ts` expects it | False positive | Deliberate, no exploit shown | | |
| 12 | `trust proxy` off | Low | Code read | Won't fix | Documented in docs/02; a blind setting allows spoofing | | |
| G | gitleaks `generic-api-key` at the evidence log | Info | Inspected the match | False positive | It matched the canary SHA-256, a hash | | |
**Cross-checks:** `npm audit --omit=dev --audit-level=high` 0 vulnerabilities · hadolint clean · gitleaks (105 commits, run through `docker cp` because the daemon cannot see the host mount) 1 match, a false positive.
**Counts:** 13 items (12 Code0, 1 gitleaks); 3 confirmed, 2 false positives, 8 won't fix. Code0 precision 3/12 = 25% of its findings were real defects; 8 of 12 pointed at real properties of the code that are documented or accepted choices (won't fix) and 1 was a deliberate behaviour (false positive). Regression tests added: 6 (2 + 2 + 2). Fix commits: 3.
**Outcome:** The reviewer found all 6 planted flaws. On `main` only 3 of its 12 findings were real defects; I fixed them with 6 regression tests in 3 commits (#89). 8 findings were documented or accepted choices and 1 was a false positive. Checking each one by hand took longer than reading the report.

## Use 4 — PR gate (PR Reviewer + 📐 Spec Keeper)
| PR | My notes (count) | PR Reviewer findings | Spec Keeper findings | Accepted | Rejected | Unique catches (not in my notes) | Doc mismatches | Minutes spent |
|---|---|---|---|---|---|---|---|---|
| #46 docs | none written | 10 | — | 7 (+2 handled elsewhere) | 1 | not measurable (no notes) | 7 | 1.2 (Code0 run: 1m13s, 8.5k tokens) |
| #47 T0.1 | none written | — | 6 (brief run by Code0 before the custom agent existed) | 5 (2 fixed, 3 deferred) | 0 (1 already handled) | not measurable (no notes) | 1 (ADR-0003 wording) | 1.5 (Code0 run: 1m32s, 7.0k tokens) |
| #56 + #57 (reviewed after merge) | none written | 11 (one combined report with Spec Keeper) | 0 contradictions; confirmed the #57 docs/04 edit matches the code | 8 (6 fixed, 2 deferred to planned tasks) | 3 (won't fix) | not measurable (no notes) | 3 | 1.6 (PR Reviewer 42 s, Spec Keeper 40 s, summary 16 s) |
| #71 T2.4 (reviewed after merge) | not measured | 0 blockers, 3 follow-ups (reviewer split not recorded) | not recorded | pending | 0 | not measured | pending | not recorded |
| #72 T2.5 (reviewed after merge) | not measured | 1 major, 4 minor, nits (reviewer split not recorded) | agreed with the auth-ordering finding; 1 item it could not confirm (concurrent duplicate returning 500) | pending | 0 (1 resolved by documenting, 1 not reproduced) | not measured | pending | not recorded |
| #71 re-run on `main` after #74-#76 | not measured | 0 blockers, 3 minor (all already fixed), 1 nit open | not run separately | 3 (already fixed) | 0 | not measured | 0 | not recorded |
| #72 re-run on `main` after #74-#76 | not measured | 1 major (accepted, documented), 3 minor (already fixed), 3 nits open | confirms its two main findings (auth before body, `lastUsedAt` wording) are fixed | 4 (1 accepted and documented, 3 already fixed) | 0 | not measured | 0 | not recorded |
| #78 T3.1+T3.2 (reviewed before merge) | not measured | 11: 3 must-fix (1 major), 2 optional quick wins, 6 docs and follow-ups (one combined report with Spec Keeper; agent split not recorded) | agreed on the verdict, merge after fixes | 8 (3 must-fix, the limiter leak, 3 docs wordings, the dependency rationale) | 0 (3 deferred on purpose) | not measured | 3 | not recorded |
| #79 T3.3+T3.4+T3.8 (reviewed before merge) | not measured | 7: 1 major, 4 smaller, 2 nits (plus 3 repeats of #78 findings, already fixed) | not run on this PR | 5 | 2 (with reasons) | not measured | 1 | not recorded |
| #81 T3.5+T3.6+T3.7 (reviewed before merge) | not measured | 12: 2 must-fix, 4 missing tests, 3 follow-ups, 3 nits (the ambiguous short sha is in both the tests and the follow-ups) | not run on this PR | 8 | 3 (1 more, strict schemas, left for the author to decide) | not measured | 1 | not recorded |
| #83 T4.1-T4.2 (reviewed before merge) | not measured | 6: 1 major, 3 minor, 2 nits (reviewer split not recorded; the review says the tests, lint and CI were not run) | not run on this PR | 3 (all fixed) | 0 (2 nits left as they are, 1 PR description item pending) | not measured | 0 | not recorded |
| #84 T4.3-T4.5 (reviewed after merge) | none pasted | 7: 0 major, 4 minor, 3 nits (self-review as PR Reviewer; tests, lint and CI were not run by the reviewer) | not run on this PR | 5, plus 1 partly (the missing-tests item: the cached-switch test was added, the environment-selector claim was already covered) | 1 (a resubmitted identical query is served from the 15 s cache, by design) | not measurable (no notes) | 0 | not recorded |
| #85 T4.6-T4.7 (reviewed after merge) | none pasted | 2 nits, no major or minor (same reviewer) | not run on this PR | 1 (a direct-switch focus test) | 0 (1 more handled as a measurement: the coverage claim, see below) | not measurable (no notes) | 0 | not recorded |
| | | | | | | | | |
| **Total** | | | | | | | | |
PRs #84 and #85 were merged before they were reviewed; their review came after the merge and the fixes are in the M4 close-out PR. The reviewer also noted that both PRs left "CI is green" unticked: not changed, because the box cannot be true when a PR is opened.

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
| #57 | Status and kind checks never tested alone (failed+`deploy`, success+`failed`) | test gap | no notes | accepted | added 2 tests; they killed 3 mutants (suspects.ts:54, 69) I had marked equivalent in the S0 triage | fixed; my "equivalent" verdict was wrong for a public function whose candidates the service assembles |
| #57 | Limit test checks only the length, not which 10 are kept | test gap | no notes | accepted | new test fails on a hand-made slice-before-sort variant | fixed |
| #57 | docs/04 says `Suspect[]`; code returns `RankedSuspect` and takes `SuspectCandidate` | doc mismatch | no notes | accepted | read docs/04 §6 and suspects.ts | fixed |
| #57 | docs/03 doesn't say `minutesBefore` is whole minutes or `previousSha` can be `null` | doc mismatch | no notes | accepted | read docs/03 `/changes` | fixed |
| #56 | docs/03 timeline "newest first, same tie-break as deriveTimeline" reads as id ascending on equal times | doc mismatch | no notes | accepted | compared with `deriveTimeline` (oldest first, id ascending) | fixed: exact reverse, id descending (wording came from #48) |
| #56/#57 | Invalid Date gives a NaN comparator; halfLife 0 or a negative window gives NaN/Infinity scores | bug risk (input) | no notes | accepted, deferred | read timeline.ts / suspects.ts | edges must reject: `deployedAt` validation in T2.5, `windowMinutes` 1–1440 in T3.6; `DEFAULTS` is frozen |
| #57 | Suspect and timeline types have no zod schema yet | contract | no notes | accepted, planned | read shared/ | T2.1 adds response schemas |
| #56 | Permutation loop doesn't say which ordering failed | test diagnostics | no notes | accepted | read the test | fixed: failure message names the ordering |
| #56 | Earlier-sha array copied on every success | perf | no notes | won't fix | read timeline.ts | inputs are bounded per service by the recency window (ADR-0002) |
| #57 | `deployedAt` returned as the same Date object | noise | no notes | won't fix | read suspects.ts | domain never mutates Dates; serialised on output |
| #57 | `version`/`deployedBy` can be `undefined` | noise | no notes | won't fix | read suspects.ts | dropped by JSON serialisation; optional in the schema |
| #71/#72 | Body is parsed before the key is checked, so a caller with no key gets 413 or 400 instead of 401 | bug (security ordering) | not measured | accepted (Spec Keeper agreed) | 3 tests red before the fix | fixed in #74 |
| #72 | First-event repo pin race: two first events with different repos can both be stored (rated major) | design limitation | not measured | accepted and documented, no database fix | unit test with both reads before either write; real-Mongo concurrent test (201 or 409, never an error) | already in docs/03 and ADR-0002; docs/02 now points to them; 2 tests pin it (#74) |
| #71/#72 | `services/` imports its error classes from `http/` | style (layering) | not measured | accepted | lint rule failed on the 2 existing imports before the move | fixed in #74: errors moved to `server/src/errors.ts`, lint rule added |
| #71/#72 | Derived idempotency key ignores `status`, so a failed and a successful report for the same moment collapse into one | bug (data loss) | not measured | accepted, option 1 (put status in the key) chosen by me | 3 tests red before the fix | fixed in #74 |
| #71/#72 | A refused API key leaves no log line | test gap / observability | not measured | accepted | 4 tests red before the fix | fixed in #74: one warn with request id and prefix only |
| #71/#72 | `lastUsedAt` is written on every authenticated request | perf | not measured | accepted | 2 tests red before the fix | fixed in #74: skipped when under 60 s old |
| #71/#72 | docs/02 and docs/03 miss auth-before-body order, `lastUsedAt` timing, CLI rules, rate limit and helmet timing | doc mismatch | not measured | accepted | read the docs against the code | fixed in #74 |
| #72 (Spec Keeper) | A concurrent duplicate might return a 500 | bug risk (unconfirmed by the reviewer) | not measured | not reproduced, no fix | 5 rounds of 60 identical concurrent events with no key and 3 time spellings: one 201 and 59 x 200 each round; test file passed 6 of 6 runs on real Mongo | test kept as a guard (#74); code unchanged |
| #71 | No way to list keys or revoke one by id; a prefix clash leaves the operator stuck | missing feature | not measured | accepted | 15 tests red before the code; ran the commands against a real Mongo | fixed in #75 |
| #71 | `.env not found. Continuing without it.` printed by the key commands | style (noise) | yes (in my M2 review) | accepted | reproduced; the message is Node's own, printed by each of the two launches `tsx` makes | fixed in #75 |
| #71 (re-run) | `findActiveByPrefix` queries `prefix` with no index | perf (nit) | not measured | deferred until I approve the index change (AGENTS.md "Ask before you...": data-model index) | read `apiKeys.ts`: the only index is `keyHash`; the collection holds a handful of keys and the query runs only from the CLI | open; no index added |
| #72 (re-run) | The 409 message names the pinned repo | noise | not measured | won't fix | read `ingest.ts`: only an authenticated caller sees it, and they can already read their own service's repo | none |
| #72 (re-run) | A retry with no `deployedAt` counts as a new event | doc mismatch (already documented) | not measured | no change | docs/03 "Idempotency key" already says so, and `report-deploy.sh` always sends `deployedAt` | none |
| #72 (re-run) | The duplicate-event path can become a 500 if the lookup after a duplicate-key error finds nothing | bug risk (unreachable) | not measured | no change | needs a row to vanish between two steps and rows are never deleted; see the concurrency test above | none |
| #71/#72 (re-run) | Nothing throttles repeated bad keys until the rate limiter exists | security gap (known) | not measured | already planned | docs/08 puts the limiter in T5.1; docs/02 and docs/03 now say it is not wired | open until T5.1 |
| #78 | A real `AbortSignal.timeout` is retried: Octokit reports it as a status-500 error and only `AbortError` passes through (major) | bug | not measured | accepted | read `@octokit/request`'s source; a real `AbortSignal.timeout(1)` against a hanging fetch failed the new test; the old test used `AbortSignal.abort()`, which Octokit passes through | fixed in #78: the retry check asks our own signal whether it fired |
| #78 | Empty commit author, date or message makes Mongoose reject the cache write, so that pair is never cached | bug | not measured | accepted | real-Mongo test with empty strings failed first | fixed in #78: the fields default to `""` |
| #78 | The gateway, compare service and limiter are not wired into the app | process | not measured | accepted: it was deliberate | read `main.ts` | PR body now says so; wired in #79 with the overview that uses them |
| #78 | The limiter leaks a slot if the wrapped call throws before returning a promise | bug risk | not measured | accepted | test with a gateway that throws synchronously failed first | fixed in #78 |
| #78 | A bad token (401) or a plain 403 is reported as an outage | observability | not measured | accepted | read `github.ts` | fixed in #78: one structured warning with the HTTP status; never the token |
| #78 | docs/02 wording on who maps errors to `unavailable`, retry and timeout rules, and the scope of 422 | doc mismatch (3) | not measured | accepted | read docs/02 against the code | fixed in #78 |
| #78 | No pause before the retry; an open-ended queue wait behind the 4-call limit; not-found results are never cached | follow-up (3) | not measured | deferred on purpose | read the code | stated in the PR body; the 8-second read budget (#79) bounds the wait; the missing negative cache is a documented known limitation |
| #79 | The seed has no production guard: it writes 28 events to whatever `MONGO_URL` points at and pins `api`, `web`, `worker` to the seed repo (major) | security / operability | not measured | accepted | read `cli/seed.ts`; after the fix, a real Mongo shows 0 rows without `--yes` and 28 with it | fixed in #79: the target (host and database name only) is printed and `--yes` is required |
| #79 | A database that already has a seed service under another repo fails with "Failed (ConflictError)" | bug (UX) | not measured | accepted | ran it against a real Mongo | fixed in #79: the message names the service and its repo |
| #79 | `listServices` makes one extra query per service | perf | not measured | rejected | read the repository | one indexed lookup per service is cheaper than the alternative, an aggregation that scans the whole collection |
| #79 | Rule 4 (degrade instead of failing) is stated for all failures but only covers GitHub; a Mongo failure is a 500 | doc mismatch | not measured | accepted | read docs/02 | fixed in #79 |
| #79 | The timeline cannot tell "end of history" from "end of the 90-day window" | contract | not measured | rejected | read docs/03 | docs/03 already says the window; a contract field is not worth it until the UI needs one |
| #79 | `OVERVIEW_BUDGET_MS` is imported from the overview file by the service page; `pagination.ts` filters the whole list | style (nits) | not measured | accepted | read the code | fixed in #79: `READ_BUDGET_MS` in `deadline.ts`; a comment says why |
| #81 | `/changes` copies a service's whole event list for every event (quadratic) | perf bug | not measured | accepted | a test counting array-iteration steps: 4,510,519 steps for 3,000 events before, under 60,000 after | fixed in #81 |
| #81 | `recentAll` has no upper bound: for a time 80 days ago it loads about 170 days of events | perf | not measured | accepted | read the query; real-Mongo test of both ends | fixed in #81: `recentAll(since, until)`; a hard cap was not added because it would silently drop history |
| #81 | Missing tests: a compare truncated at 250, a full sha that does not exist, an ambiguous short sha, a merged PR with no merge commit | test gap (4) | not measured | accepted 3, rejected 1 | wrote them; the ambiguous one needs real evidence | 3 added in #81 |
| #81 | An ambiguous short sha should say "use a longer sha" instead of "Commit not found" | UX | not measured | rejected | tried a 1-character prefix matching 7 commits in this repo: GitHub answered `422 No commit found for SHA: a`, the same as for an unknown sha | nothing to tell them apart by; docs/03 says both are a 404 |
| #81 | Response schemas are not strict, so the server could add a field without a test failing | contract | not measured | not changed | read `shared/` | my decision, not changed (see Decisions): `.strict()` in `shared/` would make the client reject fields the server adds later; a test-only strict check is possible |
| #81 | The lookup's 8-second budget starts after the PR or sha lookup | doc mismatch | not measured | accepted | read `lookup.ts` | fixed in #81: docs/03 says what the budget covers |
| #81 | A comment on `(query.sha ?? "")`; `contractAgent` misses `.end(cb)`; `pr=1e3` and `pr=" 12 "` pass coercion | nits (3) | not measured | accepted 2, rejected 1 | read the code | two comments added; the coercion is harmless and left alone |
| #83 | A reload or shared link on a service whose name has a dot (`/services/my.service`) returned 404, because the static fallback treated it as a missing file | bug (major) | not measured | accepted | wrote a supertest for `/services/my.service` and `/services/auth.v2`; both failed before the fix | fixed in #83: the file rule applies only under `/assets` |
| #83 | The "only the oldest 50 are listed" note used `diff.truncated`, which is only GitHub's 250 cap, so 51 to 250 pending had a cut list and no note | bug (minor) | not measured | accepted | read `pending.ts` and docs/03; a table test for 50, 51, 250 and 300 pending failed for 51 and 250 | fixed in #83: the note shows when `aheadBy` is over 50 |
| #83 | Every non-index file got the one-year immutable cache header, though only `/assets` files are hashed | bug (minor) | not measured | accepted | a test with a favicon outside `/assets` failed first | fixed in #83: immutable only under `/assets`, `no-cache` elsewhere |
| #83 | PR description: duplicate `Closes #28`, a stray "My review notes:" line | doc | not measured | accepted, not yet applied | read the PR body | I have not edited the PR body |
| #83 | A 200 with a non-JSON body is reported as a contract mismatch; `queries.ts` has only `useOverview` | nits (2) | not measured | not changed | read the code | the first is a fair wording of the same failure; the second is the planned slice |
| #84 | After switching between two already-loaded service pages, the lookup bar keeps the other service (so Look up queries the wrong one), the old result and the timeline filter | bug (minor) | no notes pasted | accepted | a test going api, web, api through links failed on main and queried the wrong service; two more tests with both services already loaded (old result stays, filter stays) failed on main | fixed in the close-out PR: the page content is keyed by service |
| #84 | Refresh reloads only the service details, not the timeline | bug (minor) | no notes pasted | accepted | a test counting timeline calls after Refresh failed on main | fixed in the close-out PR: Refresh reloads both |
| #84 | The lookup's chosen service can point at a service the list no longer offers | bug (minor) | no notes pasted | accepted | a test that drops the chosen service from the list failed on main | fixed in the close-out PR: the selection falls back to the first listed service |
| #84 | Missing tests: a switch between cached service pages, and the changes page environment selector | test gap (2) | no notes pasted | accepted 1, rejected 1 | read the tests | the switch tests were added with the fix; "sends the chosen environment, service and window" already covers the selector |
| #84 | With a failed overview request the changes page's Environment and Service selects are silently empty | UX (nit) | no notes pasted | accepted | a test with a rejected overview failed on main | fixed in the close-out PR: a short note says why |
| #84 | A commit's `url` from the server is linked without a check | hardening (nit) | no notes pasted | accepted | a test with a `javascript:` url failed on main | fixed in the close-out PR: only `https://github.com/` urls become links |
| #84 | A resubmitted identical what-changed query is served from the 15 s cache | UX (nit) | no notes pasted | rejected | read the query setup | the 15 s stale time is the agreed design |
| #85 | The "far above 70/60" client coverage claim is not checked by CI (the gate is T5.6) | process (nit) | no notes pasted | edited (measured, no code change) | measured from the raw v8 data after the close-out fixes: client 99.6% lines, 99.1% branches | recorded here |
| #85 | The focus test follows a link through the Overview, so a direct switch between services is not covered | test gap (nit) | no notes pasted | accepted | read the test; the new direct-switch test passes on main, so it is a guard, not a bug | added in the close-out PR |
**Found by me while verifying, not by a reviewer:** Octokit prints its own `GET ... - 404` line to the console on a failed request (seen in a real seed run; fixed in #79); the mutation run could not start because the sandbox left out `docs`, which the new docs-sync test reads (fixed in #81); `deriveTimeline` copies a list per successful deploy and scans it with `includes`, so it is quadratic in one environment's successes (older M1 code, noted in #81, not fixed). Hand-made mutants also showed real test gaps that no reviewer had named: a limiter that never freed its slot after 4 calls (#78), a route that ignored `limit` and version labels that were only tested for consistency (#79), a compare made against another service's repo and a time budget never cancelled (#81).
**Correction to the #81 description:** it said three mutants survived at first. Two did (the compare using another service's repo, and the budget never cancelled); the third item, a test for a previous deploy 80 days before `at`, was added in the same step and its mutant was already killed.
**How to read the #71/#72 rows:** the first two summary rows are my reading of the first two reports as they were given to me. The two "re-run" rows are a second PR Reviewer run on `main` after #74 to #76, so most of its findings were already fixed; its raw text was pasted in by me and its counts are used as written. It says it did not run the tests or CI. The rows above are the follow-up items that came out of those reviews. They are not mapped one to one to the reviewers' own numbered findings, and each item's PR is shown as #71/#72 where the report did not say which. "Already found by me?", the notes count and "unique catches" are `not measured` for these PRs: the "My review notes" section was dropped from the PR template on 2026-12-19, so there is no baseline to compare against. Cells still marked `pending` (accepted counts and doc mismatches for the first two rows) need the reviewers' raw reports.
**Escaped defects after merge (if any):** Yes, found by reviews that ran after the merge: #72 (the derived idempotency key ignored `status`; fixed in #74) and #84 (the lookup bar kept the other service, Refresh did not reload the timeline, the chosen service could fall outside the list; fixed in the close-out PR). None reached a release.
**Outcome:** The reviews found real bugs that I could confirm with a failing test (the #84 items, the #72 key). Reviews of #56, #57, #71, #72, #84 and #85 ran after merging, so they could not stop those merges. A run took one to two minutes, but triage took longer. I wrote my own notes for only a few PRs, so I could not measure how many findings were unique to the reviewers.

## Optional Use 5 — Functions / Code Graph truth-check
Not done.

---

## Where Code0 did not help
(limits hit, wrong or noisy output, slowdowns, things that were faster by hand; be specific)

- **Plans are bound to one branch (found 2026-12-19, M2).** A plan session stores one `planBranch` (here `feat/t2.2-config`) and every phase run checks that branch out first, whatever branch the working tree is on. This conflicts with the repo's one-branch-per-task rule: after T2.2 and T2.3 had merged, Phase 2 still ran on the stale T2.2 branch, which lacked T2.3 (`ports.ts`, the repository, `pino`), so Code0 correctly refused to continue and stopped. Two runs were lost. Switching branches by hand did not help, because the next run switched back (visible in `git reflog`). The panel header ("editing · feat/t2.2-config") shows the branch but offers no way to change it. Evidence: the `git reflog` checkout events right after my switch, and the `planBranch` field in that session's file under the extension's `agent-sessions` folder. Workarounds: one new Code0 session per task, or merging `main` into the plan branch before each phase. I built the rest of M2 myself, so the M2 Code0 commit count stays at 0.
- **The allowlist was too narrow to finish a task.** Code0 could not run `git`, `npm install` or `prettier --write`, so each task needed a person to commit and install, even though its plan listed those commands.

## Decisions
Response schemas stay non-strict on purpose. Strict checks apply to what clients send (ingest does this). Strict responses would make the UI reject fields the server adds later, and the contract tests already catch a server leaking a field.

## Lessons
- A finding only counted once I could check it with a failing test, a measurement or a document. Reports I could not check cost time and gave nothing.
- Mutation testing showed what coverage could not: line coverage stayed at 100% while the score went from 93.84% to 97.05%.
- Most of Test Writer's output was noise (82 of 99 proposals rejected). I would use it only on files with a known gap.
- Reviews that run before merging are worth more than reviews after it. Six PRs were reviewed after merging, so their findings became follow-up fixes.
- A planner's defaults need reading against the repo's rules. The one-branch-per-plan limit broke my one-branch-per-task rule and lost two runs.

## Process notes
- PRs #84 and #85 were merged before the Code0 review of them.
- A page title that follows the route was added in T4.6, beyond the task list.
- The UI design pass was done after M5 (#91 and #92).

## Other AI tools used (declare)
See the AI section of the README ("Other AI tools").
