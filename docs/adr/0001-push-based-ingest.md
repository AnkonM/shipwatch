# ADR-0001: Push-based ingest that never depends on GitHub

**Status:** Accepted · **Date:** 2026-12-18

## Context
Shipwatch needs to know when a service was deployed. Options: (a) CI pushes an event; (b) Shipwatch polls GitHub's Deployments API or the cluster; (c) a GitHub webhook.

## Decision
CI **pushes** a small JSON event to `POST /api/v1/deployments` with an API key. The ingest path touches only MongoDB. GitHub is consulted only on *reads*, to explain what sits between two commits.

## Consequences
+ Works with any CI and any hosting, not only GitHub-based deploys.
+ A GitHub outage or rate limit can never lose or reject a deploy event.
+ Simple to test: ingest tests need no GitHub fake.
− Teams must add one CI step (mitigated by a ready-made script and a smoke test that runs it).
− Events can arrive late or twice → handled by idempotency keys and order-independent derivation (ADR-0002).

## Alternatives rejected
Polling GitHub Deployments (GitHub-only, rate limits, delay) · webhooks (needs public endpoint and signature handling for little gain in v1) · cluster polling (out of scope, much more machinery).
