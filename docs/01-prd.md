# 01 — Product requirements

## Problem
Small teams cannot answer three everyday questions quickly: **Is my fix live? What is waiting on staging? What changed right before things broke?** The facts are scattered across CI logs, GitHub, and chat.

## Users
| User | Question |
|---|---|
| Developer | Is my PR live? |
| QA / PM | What is on staging that I should test? |
| On-call engineer | What changed before 14:05? |
| Release manager | What ships if we promote staging to prod? |

## Goals / non-goals
**Goals:** a single read-only dashboard fed by a one-line CI step; correct under duplicates, retries, out-of-order events and GitHub outages; easy to run (`docker compose up`).
**Non-goals (v1):** triggering deploys, user accounts/SSO, Slack alerts, Kubernetes polling, feature-flag integrations, multi-tenant isolation, root-cause analysis.

## Scope (MoSCoW)
| | Item |
|---|---|
| **Must** | Ingest API + API keys · Environment grid · Service detail with pending changes · Staleness/behind badges · "Is my PR/commit live?" lookup · "What changed?" suspects view · Deploy timeline with rollback marks · Seed script · Docker Compose · CI |
| **Should** | Changelog markdown from pending changes (pure function `buildChangelog`) · README badge endpoint |
| **Could** | Manual events (config/flag/migration notes) · Playwright smoke |
| **Won't** | Alerts, auth for read UI, multi-tenant, SSO |

**Cut line:** drop from the bottom of this list first. The MVP floor is Must-minus-"What changed?" plus docs; "What changed?" is the signature feature and is kept unless time is critical.

## User stories and acceptance criteria
**US-1 Report a deploy.** *Given* a valid API key, *when* CI POSTs a deploy event, *then* it is stored and visible on the grid within one refresh. *Given* the same event again (same idempotency key), *then* no duplicate is created and the response says `duplicate: true`. *Given* an invalid key or malformed body, *then* 401 or 400 with the standard error shape and nothing stored.

**US-2 See what is live.** *Given* deploys in several environments, *when* I open the overview, *then* each service shows its live version, deploy time, and deployer per environment, ordered by `ENV_ORDER`. A failed deploy never replaces the live version but is shown as "last attempt failed".

**US-3 See what is waiting.** *When* I open a service, *then* I see the commits (with PR numbers when parseable) between each adjacent environment pair, newest last, with a truncation notice if the diff exceeds 250 commits.

**US-4 Spot staleness.** *Then* pre-production environments show `ok/warn/stale` from deploy age (thresholds from config), and promotions show how far the source is ahead. Badges use text and icon, not colour alone.

**US-5 Is my PR live?** *When* I enter a PR number or commit SHA for a service, *then* each environment says yes / no / unknown, and "not merged" is reported for open PRs.

**US-6 What changed?** *When* I enter an incident time, *then* I see deploys in the lookback window before that time, ranked by a documented score (newest and more important first); events after the time are excluded; failed deploys are excluded.

**US-7 History.** *Then* each service has a timeline of events labelled deploy / redeploy / rollback / failed.

**US-8 Resilience.** *Given* GitHub is down or rate-limited, *then* the overview still renders with `diff.state = "unavailable"` and ingest is unaffected.

## Success metrics (for the demo and README)
- All three questions answered from the UI in ≤10 seconds each on seeded data.
- Ingest accepts a duplicate burst of 20 identical events and stores exactly one.
- Overview renders with GitHub disabled.

## Constraints and assumptions
- Single team, single Mongo, one app container. Read endpoints are unauthenticated in v1 (ADR-0004).
- Commits are identified by full 40-char SHAs. Branch names are never compared (immutability makes caching safe).
- PR numbers come from commit messages (`(#123)` squash style, or `Merge pull request #123`). Rebase-merged commits without a number show no PR link.

## Known limitations (also listed in README)
No read auth · PR detection is message-based · diffs over 250 commits are truncated · no retention policy · timeline derivation reads a service's events from the last 90 days on every request, and `deriveTimeline` copies a list per successful deploy, so cost grows roughly with the square of deploys per environment inside the 90-day window; fine at demo scale.

## Risks
| Risk | Mitigation |
|---|---|
| GitHub rate limits during demo | Cache forever by SHA pair; optional `GITHUB_TOKEN`; seed uses few repos |
| Scope creep | MoSCoW + cut line; PRs ≤1 task |
| Demo looks empty | `npm run seed` builds realistic data from a real public repo |
| Code0 sign-in/limits | Preflight in M0; spend Code0 requests on the 4 planned uses (docs/07) |
