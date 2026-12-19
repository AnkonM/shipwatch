# ADR-0006: Reads look back 90 days, plus each environment's latest success

**Status:** Accepted · **Date:** 2026-12-19

## Context
ADR-0002 derives rollback, redeploy and live state on read, and says reads are "bounded by recency". It does not say how far back.

## Decision
- The window is **90 days**, a constant (`HISTORY_WINDOW_DAYS`), not a setting.
- Each environment's **latest success** is always loaded as well, whatever its age, so live state is never wrong or missing.

## Consequences
- A return to a version that was last deployed **before the window** is labelled `deploy`, not `rollback`, because that earlier deploy is not loaded.
- A failed attempt older than the window, and not newer than the live version, is not shown.
- Reads stay cheap however long a service has existed.
