# GitHub fixtures

Responses for the GitHub adapter tests, so no test touches the network. Each file is
`{ "status", "headers", "body" }`; a file with a `"synthetic"` key says why it was not captured.

**Captured from the real API** (public repo `AnkonM/shipwatch`, trimmed to the fields the adapter reads):
`compare-ahead`, `compare-identical`, `compare-behind`, `compare-diverged`, `pull-merged`,
`commit-resolve`, `commits-list` (the newest 30 commits of the repo, used by the seed), `error-404`,
`error-422-unknown-sha`.

**Synthetic:** `pull-open`, `error-403-ratelimit`, `error-500`. A 250-commit compare is built in code
by `aCompareBody` in `server/test/githubFixtures.ts`, because this repo has fewer than 250 commits.

What the real responses showed: a `behind` compare has `total_commits: 0` and no commits; a
`diverged` one lists only the commits ahead; an unknown full SHA is a 404 on compare, while an
unknown short SHA is a 422 on the commit endpoint.
