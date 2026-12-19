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
Lowercase, from `main`. Up to M2, one branch per task: `type/task-id-short-name`, for example `feat/t1.2-timeline` or `ci/t0.2-verify-workflow`. From M3, one branch per group of related tasks: `type/m3-short-group-name`, for example `feat/m3-github-gateway`. Other branches (`docs/…`, `fix/…`) use `type/short-name`.

## Pull requests
- Up to M2: one build-plan task per PR, and the PR title is the task's commit subject.
- From M3: one PR per group of 2–3 related tasks in a milestone. The group is agreed in the milestone plan. The PR title is a plain summary of the group in commit format (for example `feat(server): add the GitHub gateway and compare cache`). The body lists every task with its own `Closes #n`.
- Inside a group, each task is still its own commit. Its subject is the task title from docs/08, unchanged, and it ends with a `Refs: T3.x` footer.
- Fill in the PR template.
- Merge with a merge commit after CI is green. No squash, no rebase merges.

## Checks
`npm install` turns on the local hook (`git config core.hooksPath .githooks`). CI runs `scripts/check-commits.sh` on every pull request, so the same rules apply everywhere.
