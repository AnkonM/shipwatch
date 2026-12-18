#!/usr/bin/env bash
# Table of good and bad messages for scripts/lint-commit-msg.sh. Run in CI.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
fail=0

check() { # expected(pass|fail) message
  printf '%b' "$2" > "$tmp"
  if "$here/lint-commit-msg.sh" "$tmp" >/dev/null 2>&1; then got=pass; else got=fail; fi
  if [[ "$got" != "$1" ]]; then
    echo "FAIL: expected $1, got $got for: $(head -n1 "$tmp")"; fail=1
  fi
}

check pass 'feat(domain): derive timeline and live state from deployment facts'
check pass 'fix: keep live version when a deploy fails'
check pass 'chore: Code0 preflight'
check pass 'refactor(server)!: rename ingest route\n\nBREAKING CHANGE: clients must call /deployments.'
check pass 'test(domain): cover rollback after redeploy\n\nThe old test missed a repeat of an older sha.\n\nRefs: T1.2\nCloses #12'
check pass 'Merge pull request #12 from owner/feat/t1.2-timeline'
check pass 'docs: add setup guide\n# a git comment line\n'
check pass 'build(deps): bump vitest from 3.2.3 to 3.2.4\n\nBumps vitest.\n\nSigned-off-by: dependabot[bot] <support@github.com>'
check fail 'Add timeline'
check fail 'feature: add timeline'
check fail 'feat(Domain): add timeline'
check fail 'feat: add timeline.'
check fail 'feat:add timeline'
check fail 'feat: '
check fail "feat(domain): $(printf 'x%.0s' {1..70})"
check fail 'feat: add timeline\nbody without blank line'
check fail 'feat: add timeline\n\nCo-Authored-By: Someone <a@b.c>'
check fail 'feat: add timeline\n\nSome-Session: https://example.com/x'
check fail "feat: add timeline\n\n$(printf 'y%.0s' {1..101})"

if (( fail )); then exit 1; fi
echo "commit lint: all cases behave as expected"
