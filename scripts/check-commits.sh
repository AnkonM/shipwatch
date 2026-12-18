#!/usr/bin/env bash
# Checks every non-merge commit between <base> and HEAD with lint-commit-msg.sh.
# Usage: scripts/check-commits.sh origin/main
set -euo pipefail
base="${1:?usage: check-commits.sh <base-ref>}"
here="$(cd "$(dirname "$0")" && pwd)"
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
bad=0
for sha in $(git rev-list --no-merges "$base..HEAD"); do
  git log -1 --format=%B "$sha" > "$tmp"
  if ! "$here/lint-commit-msg.sh" "$tmp"; then
    echo "  in commit ${sha:0:7}" >&2
    bad=1
  fi
done
exit "$bad"
