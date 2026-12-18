# ADR-0002: Store immutable facts, derive state on read

**Status:** Accepted · **Date:** 2026-12-18

## Context
"What is live", "was that a rollback", and "which services exist" could be stored as mutable state updated by each event, or computed from the event log.

## Decision
Persist only immutable **deployment facts**. Compute live state, deploy/redeploy/rollback classification, and the list of services/environments on read, via pure functions in `domain/`. No registry collection; no mutable "current version" document.

## Consequences
+ **Order-independent:** late or out-of-order events cannot corrupt state; tested as a property over permutations.
+ Idempotent by construction (unique idempotency key).
+ Pure functions are cheap to test thoroughly and to mutation-test.
+ No migrations when classification rules change; history re-derives.
− Each read processes a service's recent events (O(n)); fine up to tens of thousands per service, and queries are bounded by recency. A materialised view is the next step if needed.
− Because of that window, reads also load the latest success per environment regardless of age, so live state is always correct. Rollback detection still only sees SHAs inside the window plus those latest successes: a rollback to a SHA last deployed before the window is labelled "deploy".
− **Known limitation:** classification uses SHA history only. Rolling *forward* to a SHA that was deployed before is labelled "rollback". A future optional `intent` field or ancestry check could fix it; the current behaviour is pinned by a test.
− Two simultaneous first events for a new service with different repos could both succeed (no registry to pin the repo atomically). Accepted for v1.

## Alternatives rejected
Mutable "current state" documents (order-sensitive, harder to test, loses history) · event sourcing framework (overkill).
