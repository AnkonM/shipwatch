# 07 — Code0 usage plan

The brief asks for **3–5 specific, genuine uses**, each documented with *how it helped, what you verified independently, and the outcome*. This plan commits to **4 core uses + 1 optional**, chosen where Code0's features meet the highest-weighted criteria (technical implementation, code quality, AI usage, testing), and each is designed to produce **measurable evidence**.

Rules of engagement:
1. The product idea was chosen independently of Code0 (see docs/01). Code0 is used where it genuinely helps, not to shape the app.
2. **No invented numbers.** Capture a baseline *before* using Code0, then the result *after*. Report disappointing results as they are.
3. If any other AI coding tool is used, say so in the README. Credit Code0 only for what Code0 did.
4. Code0's marketing claims (speed, token savings, "~0" hallucination) are unverified; do not repeat them. Report only what you measured.

## Code0 capabilities used (confirmed on the marketplace page, Dec 2026)
Modes: Normal, Auto, **Planned**, Coffee · **Plans and Tasks** (phases, tasks, open questions, command allowlist; each task committed on completion with the task title as the message) · agents: **PR Reviewer, Security Reviewer, Bug Hunter, Test Writer, Git Helper**, plus **custom agents** (name, emoji, one-line role) · **Code Graph** and **Functions** (end-to-end trace) · **Session Usage** (per-day tokens, prompts, tool calls, working time, 1–90 days) · Git Tree. Naming note: earlier research called the trace feature "Flow Trace"/"Feature Map"; the current page says Functions. Use whatever the UI shows.

Constraints to plan around: needs a Frigga account in an organisation; backend is a free OpenRouter account or a supported CLI (Claude Code, Codex, Copilot CLI, Cursor); the README and marketplace differ on requirements; free OpenRouter has a daily request limit and tool turns consume several requests; the index covers committed code on the default branch.

## Preflight (M0, ≈20 min) — do this first
- [ ] Install `frigga.code0`, sign in, confirm organisation access. **If sign-in fails, contact Frigga immediately**; the brief requires the tool.
- [ ] Decide the backend (OpenRouter free vs a CLI); note which in the evidence log.
- [ ] Find **Session Usage**; screenshot the empty baseline (day 0).
- [ ] Run one trivial chat to learn the daily limit behaviour. Note it.
- [ ] Push the scaffold + docs to `main` so the Code Graph indexes real content.
- [ ] Create the custom agent **📐 Spec Keeper** — role: *"Compare the changed code with docs/04-domain-logic.md, docs/03-data-model-and-api.md and AGENTS.md; list every mismatch; ignore style."*

## Budget
Spend Code0 requests where value is highest (the four uses below). Do routine scaffolding and boilerplate by hand or with other tooling, and say so. Schedule the uses: Use 1 at the start of M1, M2 and M3 · Use 2 at the end of M1 (domain) and once more at the end of M4 (client) · Use 4 on every PR · Use 3 in M5.

---

## Use 1 — Planned mode → Plans and Tasks drives milestone execution
**Why this is high-value:** technical implementation and code quality are 45% of the grade. A reviewed plan with open questions catches design gaps *before* code, and per-task commits give an atomic, readable history for free.

**How:**
1. Mode **Planned**. Prompt:
   > Read AGENTS.md, docs/03 and docs/08 (milestone <Mx>). Produce a plan with phases, tasks, subtasks and open questions. Each task title must be a Conventional Commit subject (`type(scope): summary`, ≤72 chars) and one reviewable commit. List exact commands for the allowlist and exclude anything destructive (no `rm -rf`, no force-push). Where the docs are ambiguous, raise an open question instead of assuming. Do not write code.
2. Review critically: every task maps to an acceptance criterion; trim the allowlist; answer each open question (architectural answers → ADR).
3. Execute in **Normal** mode for M1–M2 (confirm each command, to stay in control and understand the code); allow **Auto** only for small unambiguous edits.

**Baseline:** the same milestone estimate in docs/08 (hours); M0 was done by hand (compare commit hygiene).
**Independent verification:** run the tests and read every task diff before it lands in a PR; check that task order respects layering; run `scripts/check-commits.sh`.
**Evidence to capture:** screenshot of the approved plan · count of tasks, open questions, and *how many open questions changed the design* (list them) · tasks edited/rejected by you and why · % of Code0 commits passing the commit-subject check without edits · actual vs estimated hours · Session Usage for those days.

## Use 2 — Test Writer + mutation testing: proving the tests are strong
**Why high-value:** coverage can be gamed; mutation score cannot. The domain layer is where correctness lives and where hidden edge cases hide.

**How:**
1. Write the domain tests yourself from the tables in docs/04 (TDD). Run `npm run mutate` → **baseline score S0** and the list of surviving mutants.
2. Agent **Test Writer**, per domain file. Prompt:
   > Target `server/src/domain/<file>.ts`. Read docs/04 §<n> and the existing `<file>.test.ts`. Add tests for edge cases the existing tests miss, in this repo's style (`it.each`, builders). Do not modify production code. Add a one-line comment per test naming the behaviour it protects.
3. Review each generated test: **accept / edit / reject** with a reason (reject snapshot-style or implementation-coupled tests).
4. Re-run mutation → **S1**. If any generated test fails: hand it to **Bug Hunter** *after* diagnosing yourself; log whether it found the root cause you found.
5. Repeat for the client components once (smaller scope).

**Baseline:** S0 and coverage before. **Independent verification:** each accepted test must kill ≥1 previously surviving mutant *or* protect a documented edge; confirm by re-running Stryker, not by trusting the test's comment. **Fallback if Stryker+Vitest is unstable:** manual mutation sample of 15 lines (docs/05).
**Evidence:** S0 → S1 (per file), surviving mutants killed, tests proposed/accepted/edited/rejected with reasons, coverage delta, any real bug found in your implementation, Stryker summary table.

## Use 3 — Security Reviewer audit measured against planted defects
**Why high-value:** security is the repo's credibility theme (CI hardening, key handling) and a real audit beats a checklist. Measuring against known defects gives an honest **recall** number, and triaging real findings gives **precision**.

**How:**
1. **Canary branch** `audit/canary` (never merged, deleted after): plant 6 known flaws — (a) raw API key stored/compared with `===`, (b) error handler returns `err.stack`, (c) `express.json()` with no size limit, (d) `x-api-key` not redacted in logs, (e) Dockerfile runs as root with `FROM node:latest`, (f) a workflow using `pull_request_target` that checks out the PR head. Keep the list sealed in `docs/evidence/` *before* running the agent.
2. Run **Security Reviewer** on the canary with scope: ingest endpoint, auth, logging, error handling, Dockerfile/compose, `.github/workflows`, dependencies. **Recall = planted flaws found / 6.**
3. Run it again on the real `main` (M5). Log each finding in the ledger with severity, how you verified it (repro curl/test/code read), verdict (confirmed / false positive / won't fix + reason), fix commit, and **regression test** for confirmed ones.
4. Cross-check with independent tools: `npm audit`, a secret scanner, `hadolint` if available. Note findings unique to Code0 and unique to the tools.

**Evidence:** recall on canaries (x/6) · findings count, confirmed, false positives (precision) · unique-to-Code0 vs tools · regression tests added · fix commits. Report a low recall honestly; that is still useful evidence.

## Use 4 — PR gate: PR Reviewer + the Spec Keeper custom agent on every PR
**Why high-value:** every PR is a chance to catch bugs, missing tests, and — uniquely valuable here — **drift between docs and code**, which feeds the documentation and code-quality scores.

**How (per PR):**
1. Run **PR Reviewer** on the branch, then **📐 Spec Keeper** on the same diff.
2. Triage every finding in the ledger: category (bug / test gap / doc mismatch / style / noise) and verdict (accepted / rejected + reason). Reproduce each accepted *bug* with a failing test before fixing.
3. Note time spent.

**Baseline:** none. The PR template no longer has a "My review notes" section (dropped 2026-12-19), so findings are judged against the code and the tests, not against a prior opinion, and "unique catches" are no longer measured. **Independent verification:** reproduction by failing test; doc mismatches confirmed by reading the cited doc section.
**Evidence:** per-PR and total: findings, accepted rate, noise rate, doc-mismatch count, time cost, escaped defects (issues found after merge, if any). Rows for PRs up to #57 keep the notes columns as recorded.

## Optional Use 5 — Functions/Code Graph as a documentation truth-check (M6)
Trace `POST /deployments` and `GET /overview` with **Functions**; compare against the sequence diagrams in docs/02 and the layering rules; use **Code Graph** to confirm no `domain/` file imports I/O modules. Count and fix discrepancies. Counts only if it yields real results; otherwise report "no discrepancies found" or omit.

---

## Metrics map (what comes from where)
| Evidence | Source |
|---|---|
| Tokens, prompts, tool calls, working time per day | Code0 **Session Usage** screenshots (daily + final) |
| Commit counts and convention compliance | `git log`, `scripts/check-commits.sh` |
| Test strength | Stryker report, coverage reports (CI artifacts) |
| Security results | Findings ledger, canary list, `npm audit` output |
| Review value | PR findings ledger |
| Time | `docs/evidence/code0-evidence-log.md` time table (est vs actual) |

## Writing it up (README "AI development experience")
For each use: **Context → What I asked Code0 → What it produced → What I verified independently (and how) → What I changed or rejected → Outcome (numbers)**. Close with **Where Code0 did not help** (limits hit, noise, slowdowns) and **Lessons**. Source: `docs/evidence/code0-evidence-log.md` (template provided).
