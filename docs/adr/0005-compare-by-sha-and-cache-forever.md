# ADR-0005: Compare commits by SHA, cache results forever, detect PRs from messages

**Status:** Accepted · **Date:** 2026-12-18

## Context
"What is waiting between staging and prod" needs a commit list between two SHAs. GitHub's compare endpoint (`GET /repos/{owner}/{repo}/compare/{base}...{head}`) provides it, returning up to 250 commits unless paginated, with `status`, `ahead_by`, `behind_by`, `total_commits`. Branch names move; SHAs do not. API calls are rate-limited.

## Decision
- Only **full SHAs** are ever compared (branch names rejected).
- Cache every *successful* compare in Mongo keyed by `(repo, base, head)` **without expiry**; never cache errors.
- Treat a response as `truncated` when `total_commits > commits.length` and say so in the API/UI instead of paginating in v1.
- Limit concurrent GitHub calls to 4, timeout 5 s, one retry on 5xx; rate-limit and outage map to `diff.state = "unavailable"`.
- Derive PR numbers from commit messages (`(#123)`, `Merge pull request #123`) rather than extra API calls per commit.

## Consequences
+ After the first view, overviews are fast and survive GitHub outages for known pairs.
+ Very few API calls per page view; demo-safe.
− Rebase-merged commits without a PR number show no PR link.
− Diffs over 250 commits are summarised, not fully listed.
− Force-pushed/deleted commits make a cached result stale but still historically correct for those SHAs.

## Alternatives rejected
Branch-name comparison (non-deterministic, uncacheable) · per-commit "associated pull requests" calls (N+1, rate-limit heavy) · pagination in v1 (more code for a rare case).
