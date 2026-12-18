# ADR-0003: One repo, npm workspaces, and a small shared contract package

**Status:** Accepted · **Date:** 2026-12-18

## Context
The brief favours a single, simple repository. The client and server must agree on request/response shapes; duplicated hand-written types drift.

## Decision
A single Git repository with npm workspaces: `server/`, `client/`, and `shared/`. `shared/` contains **only** the API contract: zod schemas, the types inferred from them, and contract constants such as the `/api/v1` base path. Until the schemas land (T2.1), the domain types are plain TypeScript types there; T2.1 replaces them with inferred ones. One Docker image serves API and built UI. No separate frontend/backend repositories, no extra build orchestrators.

## Consequences
+ One source of truth for the contract; the client parses responses with the same schemas the server tests assert against (contract tests).
+ One clone, one CI, one set of tools, atomic cross-cutting PRs.
+ One production container plus MongoDB.
− `shared/` must build before the other packages (root `build` script orders it).
− This is the **only** extra package; adding more requires a new ADR.

## Alternatives rejected
Two repos (needless coordination) · duplicated types (drift) · generating types from OpenAPI (more tooling than the project justifies).
