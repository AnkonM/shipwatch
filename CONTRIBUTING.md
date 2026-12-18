# Contributing

## Commit messages
Every commit follows [Conventional Commits](https://www.conventionalcommits.org/).

```
type(scope): summary in the imperative

Optional body: what changed and why, wrapped at 72-100 characters.

Refs: T1.2
Closes #12
```

**Subject line** (required, 72 characters or fewer in total)
- `type` is one of: `feat` new behaviour · `fix` bug fix · `test` tests only · `refactor` no behaviour change · `docs` documentation · `build` Docker, packaging · `ci` pipeline · `chore` tooling, setup · `perf` speed.
- `scope` is optional, lowercase: `domain`, `server`, `client`, `shared`, `scripts`, `deps`.
- Summary in the imperative ("add", not "added" or "adds"), lowercase start, no full stop.
- Add `!` after the type or scope for a breaking change, and explain it in a `BREAKING CHANGE:` footer.

**Body** (optional): say *why*, not what the diff already shows. Blank line after the subject.

**Footers** (optional): only `Refs:`, `Closes`/`Fixes` (issue links), `BREAKING CHANGE:` and `Signed-off-by:` (added by Dependabot). Any other `Word-Word:` footer is rejected.

**Good**
```
feat(domain): derive timeline and live state from deployment facts
fix(server): return 409 when a service changes repository
test(domain): cover rollback after a redeploy
ci: pin actions to commit SHAs
```
**Rejected**
```
Added timeline stuff.          -> no type, past tense, full stop
feat: Timeline                 -> says nothing about the change
feature(Domain): add timeline  -> unknown type, uppercase scope
```

## Branches
`type/task-id-short-name`, lowercase, from `main`: `feat/t1.2-timeline`, `ci/t0.2-verify-workflow`, `docs/t0.4-planning-docs`, `fix/overview-null-cell`.

## Pull requests
- One build-plan task per PR. Title = the task's commit subject (e.g. `feat(domain): order environments and adjacent pairs`).
- Fill in the PR template. Link the issue with `Closes #n`.
- Merge with a merge commit after CI is green. No squash, no rebase merges.

## Checks
`npm install` turns on the local hook (`git config core.hooksPath .githooks`). CI runs `scripts/check-commits.sh` on every pull request, so the same rules apply everywhere.
