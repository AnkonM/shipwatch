# ADR-0004: Read API and UI are unauthenticated in v1

**Status:** Accepted (revisit before any real deployment) · **Date:** 2026-12-18

## Context
Write access (ingest) is clearly sensitive and uses API keys. Read endpoints expose service names, repo names, SHAs, and deploy times. Adding user accounts/SSO would add auth flows, sessions, and UI far beyond a 72-hour scope.

## Decision
Ingest requires an API key. Read endpoints and the UI have **no authentication** in v1. The README and PRD state this plainly and recommend running behind a private network or reverse proxy auth.

## Consequences
+ Keeps scope on the core value and on testable logic.
+ Easy for reviewers to try the demo.
− Not suitable for the public internet with private repositories. The data exposed is metadata only (no secrets), but repo names may be sensitive.
− Listed under Known limitations and Next steps (read token or SSO).

## Mitigations in v1
Rate limiting on all routes, helmet headers, no secrets or tokens in any response, `GITHUB_TOKEN` only used server-side with read-only scope, error responses carry no internals.
