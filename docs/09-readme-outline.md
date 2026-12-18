# 09 — README outline

Reviewers give a first pass of a few minutes. The README must sell the project in the first screen and let them run it in two commands. Target length: readable in 4–5 minutes.

## Structure
1. **Title + one-line pitch + badges** (CI status, license). Pitch: *"See which version of every service is live in each environment, what's waiting to ship, and what changed before an incident."*
2. **Screenshot / 60–90 s demo GIF** (above the fold). Script: overview grid → click a service (pending commits, PR links) → lookup a PR → open "What changed?" at an incident time → show a rollback in the timeline.
3. **Why** — the three questions and who asks them (3–4 lines).
4. **Features** — short bullets mapped to the Must list in docs/01.
5. **Quick start** — exactly: `git clone … && cd shipwatch && docker compose up --build` → open `localhost:8080` → `docker compose exec app node server/dist/cli/keyCreate.js --label demo` → seed command. Total ≤6 lines. Test it on a clean clone.
6. **Report a deploy from CI** — the `report-deploy.sh` snippet and a GitHub Actions step example.
7. **Architecture** — the component diagram + layering diagram (from docs/02), 5–8 lines of prose, link to ADRs.
8. **Design decisions and trade-offs** — 4–5 bullets: store facts / derive state; ingest never calls GitHub; cache by SHA; graceful degradation; shared contract package. Each links to its ADR.
9. **Testing** — pyramid summary, how to run, coverage numbers, mutation score (real numbers from the evidence log).
10. **AI development experience** — Code0 uses 1–4 (+5), each: context → asked → produced → verified independently → outcome (numbers). Then **Where Code0 did not help** and **Lessons**. Disclose any other AI tool used.
11. **Known limitations** — from docs/01, honest and specific.
12. **Next steps** — Slack alerts, read auth/SSO, flag/config events, Kubernetes poller, retention, metrics endpoint.
13. **Project structure** — the repo map, 10 lines.
14. **Development** — commands table, Conventional Commits, how to contribute (link AGENTS.md).

## Style rules
Plain language, no jargon without a gloss · every claim backed by something in the repo · no marketing numbers · screenshots committed under `docs/images/` with alt text · links verified before submitting.
