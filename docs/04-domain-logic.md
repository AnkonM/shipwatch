# 04 — Domain logic specification

Everything here lives in `server/src/domain/` as **pure functions** (no I/O, no clock, no randomness). This file is the spec **and** the test plan: each table row becomes a test. Write tests first.

Shared types (from `shared/`): `DeploymentFact`, `TimelineEntry`, `PendingCommit`, `DiffSummary`, `Level = "ok"|"warn"|"stale"|"none"`.

```ts
type DeploymentFact = { id: string; environment: string; sha: string; version?: string;
  status: "success" | "failed"; deployedAt: Date; deployedBy?: string };
type TimelineEntry = DeploymentFact & { kind: "deploy" | "redeploy" | "rollback" | "failed" };
```

## 1. `envOrder.ts`
`orderEnvironments(names, configured): string[]` — configured names first (in configured order, only those present), then the rest alphabetically; de-duplicated. `adjacentPairs(ordered): [from, to][]`.

| Case | Input | Expected |
|---|---|---|
| all configured | names `[prod, dev, staging]`, cfg `[dev, staging, prod]` | `[dev, staging, prod]` |
| subset present | names `[prod, dev]` | `[dev, prod]` |
| unknown envs | names `[qa, dev, perf]` | `[dev, perf, qa]` |
| duplicates | `[dev, dev]` | `[dev]` |
| empty | `[]` | `[]` |
| pairs | `[dev, staging, prod]` | `[[dev,staging],[staging,prod]]` |
| single env | `[prod]` | `[]` |

## 2. `timeline.ts`
`deriveTimeline(facts): TimelineEntry[]` for **one service**.
Sort ascending by `deployedAt`, ties broken by `id` (string compare) → deterministic. Then, per environment, in order:
- `status = failed` → `kind = "failed"`.
- success and no earlier success in this env → `deploy`.
- success with the **same sha as the most recent earlier success** → `redeploy`.
- success whose sha equals an **older** earlier success (not the most recent) → `rollback`.
- otherwise → `deploy`.

`liveByEnvironment(timeline): Map<env, { live: TimelineEntry | null; lastAttempt: TimelineEntry | null }>` — `live` = latest success; `lastAttempt` = latest failed entry that is **newer** than `live` (or any failed if no live).
`previousSuccess(timeline, entry): TimelineEntry | null` — the success immediately before `entry` in the same env.
`withPreviousSha(timeline)` — every entry with `previousSha`: the sha of the success immediately before it in its environment, or `null`; one pass, and the same answer as `previousSuccess` for each entry (tested against it).

| Case | Facts (env staging) | Expected kinds |
|---|---|---|
| first deploy | A | `[deploy]` |
| forward | A, B | `[deploy, deploy]`; live = B |
| redeploy | A, A | `[deploy, redeploy]`; live = A |
| rollback | A, B, A | `[deploy, deploy, rollback]`; live = A |
| failure keeps live | A, B(failed) | `[deploy, failed]`; live = A; lastAttempt = B |
| failure then success | A, B(failed), C | live = C; lastAttempt = null |
| failure first only | B(failed) | live = null; lastAttempt = B |
| envs independent | staging A, prod B | each env's first success is `deploy` |
| out of order input | any permutation of A, B, A | identical output to sorted input (property over all permutations of ≤4 facts) |
| tie on time | two facts same `deployedAt` | ordered by `id` |
| **known limitation** | A, B, A, B | `[deploy, deploy, rollback, rollback]` — roll-*forward* to a previously deployed sha is labelled rollback; documented, test asserts current behaviour (ADR-0002) |

## 3. `staleness.ts`
`assessAge(deployedAt, now, { warnDays, staleDays }): { days: number; level: "ok"|"warn"|"stale" }`
`levelForAhead(aheadBy, { warn, stale }): "ok"|"warn"|"stale"`
Boundaries are inclusive. `level` comes from the exact fractional age; `days` is floored to one decimal, so the number shown can never sit past a boundary the level did not cross (2.96 d → `days: 2.9`, `ok`).

| Case | Input | Expected |
|---|---|---|
| fresh | age 0.5 d, cfg 3/7 | `ok` |
| boundary warn | exactly 3 d | `warn` |
| between | 5 d | `warn` |
| boundary stale | exactly 7 d | `stale` |
| clock skew | `deployedAt` after `now` | `days: 0`, `ok` |
| ahead 0 | 0 | `ok` |
| ahead 9 / 10 / 24 / 25 | cfg 10/25 | `ok / warn / warn / stale` |

## 4. `pending.ts`
`extractPrNumbers(message): number[]` — scan the **first line only**: every `\(#(\d+)\)` plus `^Merge pull request #(\d+)`. Unique, in order of appearance, integers 1–999 999 999; ignore `#0` and longer digit runs. The digit-run length is checked before the value, so a zero-padded run longer than 9 digits, such as `(#0000000001)`, is ignored.
`toPendingCommit(raw): PendingCommit` — `shortSha` = first 7; `title` = first line trimmed, ≤120 chars **including** the `…` (longer lines become the first 119 characters + `…`); `prNumbers` from above. PR numbers are ordered by their position in the line, across both patterns.
`summarizeCompare(cmp, cfg): DiffSummary` where `cmp` is the result of `compare(base = target env sha, head = source env sha)`:

| `cmp.status` | → state | fields |
|---|---|---|
| `identical` | `in_sync` | level `ok` |
| `ahead` | `ahead` | `aheadBy = cmp.aheadBy`, level via `levelForAhead`, `truncated = totalCommits > commits.length` |
| `behind` | `target_ahead` | `targetAheadBy = cmp.behindBy`, level `warn` |
| `diverged` | `diverged` | both counts, level `warn` |
| anything else | `unknown` | level `none` |

`extractPrNumbers` cases: `"feat: x (#123)"`→`[123]` · `"Merge pull request #45 from a/b"`→`[45]` · `"fix (#1) and (#2)"`→`[1,2]` · `"fix (#7)\n\nbody (#8)"`→`[7]` · `"no number"`→`[]` · `"(#0)"`→`[]` · `"(#123)(#123)"`→`[123]` · `"Revert \"x (#5)\""`→`[5]` · `"(#12345678901)"`→`[]`.

## 5. `containment.ts`
`isContained(status): boolean | null` for `compare(base = target commit, head = environment's deployed sha)`: `ahead|identical → true`; `behind|diverged → false`; other → `null`.

## 6. `suspects.ts`
`rankSuspects(candidates, { at, windowMinutes, environment, service? }, cfg = DEFAULTS): RankedSuspect[]`
`candidates` (`SuspectCandidate[]`) are timeline entries of all services with `service` and `previousSha` (`null` for the first deploy in an environment) attached. Each eligibility check holds on its own, because the service assembles candidates.

Eligibility: `status = success`, `kind ∈ {deploy, rollback, redeploy}`, environment matches, and `at − window ≤ deployedAt ≤ at` (both ends inclusive).
Score: `kindWeight × 0.5^(minutesBefore / halfLifeMinutes) × (service matches filter ? 1.5 : 1)`.
Defaults (`DEFAULTS` is one exported constant, tested): `halfLifeMinutes = 60`, weights `deploy 1.0, rollback 0.7, redeploy 0.2`, `serviceBoost 1.5`, `limit 10`.
Order: score desc → `deployedAt` desc → `service` asc. `rank` is 1-based; `score` rounded to 3 decimals in output. Sorting uses the **raw** score, so rounding never creates artificial ties; `minutesBefore` is rounded to the nearest whole minute (docs/03 shows an integer). Output carries `previousSha`; `shortSha` and `commitCount` are added by the service (docs/03), not the domain.
This is a **heuristic**, not root-cause analysis. README must say so.

| Case | Expected |
|---|---|
| deploy 10 min before vs 100 min before | 10-min one ranks first |
| equal time, deploy vs redeploy | deploy first |
| deploy after `at` | excluded |
| exactly at `at` and exactly at window edge | both included |
| failed deploy in window | excluded |
| other environment | excluded |
| service filter | matching service boosted ×1.5, others still listed |
| more than 10 candidates | 10 returned |
| tie on score and time | service name ascending |
| empty candidates / empty window | `[]` |
| score halves every 60 min | deploy at 60 min = 0.5 (±0.001) |

## 7. `changelog.ts` (Should)
`buildChangelog(commits: PendingCommit[]): string` — markdown. Group by Conventional Commit type in the title: `feat` → "Features", `fix` → "Fixes", everything else → "Other". Within a group oldest → newest. Line: `- <title without type prefix> (#pr) — <author>` (omit `(#pr)` when absent; don't duplicate a number already in the title). Empty input → `No pending changes.` Format: `## Features`, `## Fixes`, `## Other` in that order, empty groups omitted, groups separated by a blank line; the `type(scope)!: ` prefix is stripped in every group, titles that are not Conventional Commits are kept as is; within a group, equal dates keep input order; PR numbers missing from the title are appended as `(#1, #2)`.

## 8. Utilities (`sha.ts`)
`normalizeSha(s)` lowercases and validates 40-hex (throws `Invalid sha: …` on invalid) · `shortSha(s)` first 7 · `isHexPrefix(s)` 7–40 hex, case-insensitive.

## 9. `pagination.ts`
`pageTimeline(newestFirst, before: { deployedAt, id } | null, limit): { entries, next }` — pages a timeline that is already newest first (`deployedAt` descending, then `id` descending). With a cursor it keeps only entries strictly older than it (earlier time, or the same time and a smaller `id`, compared as text); then takes `limit`. `next` is the cursor of the last entry returned when older entries remain, else `null`. The cursor does not have to point at an entry that still exists. `limit` must be a positive integer (the API allows 1–200). Cases: first page · exact fit and oversized limit (`next` null) · empty list · after the oldest entry (empty) · cursor newer than everything · several entries sharing one timestamp across a page boundary (none skipped or repeated) · text order of ids (`"9"` is newer than `"10"`) · walking the whole list with every page size visits each entry once · input is not changed.

## Invariants (assert in property-style tests where cheap)
1. `deriveTimeline` is order-independent.
2. A failed fact never changes `live`.
3. `rankSuspects` never returns an entry with `deployedAt > at`.
4. No domain function reads the clock or mutates its inputs (freeze inputs in tests with `Object.freeze` deep).
