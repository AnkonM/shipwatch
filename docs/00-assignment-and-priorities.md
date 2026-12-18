# 00 — Assignment and priorities

> **Source-of-truth caveat.** The original assignment email could not be retrieved verbatim when this plan was written. Everything below is reconstructed from the requirements captured earlier. **Paste the original text at the bottom of this file and re-check every row before building.** If anything conflicts, the original wins.

## Task in one paragraph
Build a small, functional MERN app (MongoDB, Express, React, Node) in a **public GitHub repo** within **72 hours** of receiving the email. Genuinely use Frigga's own VS Code extension **Code0** during development and document **3–5 specific uses**: how it helped, what you independently verified, and the outcome.

## Required deliverables
- Public GitHub repo, working app
- README: name and description, features, tech used, architecture, setup/run instructions, screenshots or demo, **AI development experience** section
- Tests (unit and integration), known limitations
- 3–5 documented Code0 uses (this plan targets **4 core + 1 optional**)

## Evaluation weights → where effort goes
| Criterion | Weight | How Shipwatch earns it | Effort share |
|---|---|---|---|
| Technical implementation | 25% | Real logic: idempotent ingest, order-independent derivation, rollback detection, GitHub compare with caching and graceful degradation | ~30% |
| Code quality | 20% | Strict TS, enforced layering, pure domain, lint/format/typecheck gates, small PRs | ~20% |
| Problem-solving | 15% | Clear problem, justified scope cuts, ADRs for trade-offs, handling of messy cases (duplicates, truncation, outages) | ~10% (shows up in design docs and ADRs) |
| AI tool usage | 15% | 4 deliberate Code0 uses with baselines, independent verification, honest "where it didn't help" | ~12% |
| Functionality and testing | 10% | Unit + integration + contract + smoke; coverage gates; mutation score on domain | ~13% |
| GitHub repo and documentation | 10% | Milestones/issues, conventional history, CI badge, README per outline, ADRs | ~10% |
| Independent understanding | 5% | Walkthrough notes written by hand; every AI-assisted line understood | ~5% |

## What reviewers reward (from earlier research)
- 3–8 minute first pass: README and repo layout must sell the project fast.
- "Do less, better": scope discipline beats breadth. Cut line is defined in `08-build-plan.md`.
- Tests, flat clear structure, meaningful commits, explicit trade-offs and next steps.
- Reviewers assume AI use; judgment is the differentiator → log what you rejected and why.

## Non-negotiables from the brief
1. Idea first, not shaped around Code0.
2. Single monorepo; no complexity without a justification (each extra piece has an ADR: `shared/` package → ADR-0003).
3. Good practices end to end: modular code, unit + integration tests, DevOps hygiene, readable code, well-documented repo.
4. Must run from the README instructions on a clean machine.

## Traceability: requirement → artifact
| Requirement | Artifact |
|---|---|
| README sections | `docs/09-readme-outline.md` |
| Setup/run | `docker-compose.yml`, README quickstart, `npm run smoke` |
| Tests | `docs/05-testing-strategy.md`, CI badge |
| Known limitations | README + `docs/01-prd.md` §Limitations |
| Code0 uses | `docs/07-code0-usage-plan.md`, `docs/evidence/code0-evidence-log.md` |
| Architecture | `docs/02-architecture.md` (diagrams reused in README) |

## Independent-understanding checklist (write in your own words, no AI)
Before submitting, write `docs/walkthrough-notes.md` (≤1 page) answering: Why derive state at read time? Why does ingest not call GitHub? How is a rollback detected? What happens on a >250-commit diff? What would break first at 100× load and what is the fix?

## Original task text (paste verbatim here)
<!-- PASTE THE ORIGINAL ASSIGNMENT EMAIL HERE AND VERIFY THE TABLES ABOVE -->
