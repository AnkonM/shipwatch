#!/usr/bin/env bash
# Checks one commit message against the project convention (see CONTRIBUTING.md).
# Usage: scripts/lint-commit-msg.sh <file-with-message>
# Used by the local commit-msg hook and by scripts/check-commits.sh in CI,
# so the same rules apply on every machine.
set -euo pipefail

msg_file="${1:?usage: lint-commit-msg.sh <message-file>}"

# Drop git's comment lines and trailing blank lines before checking.
message="$(grep -v '^#' "$msg_file" | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}')"
subject="$(printf '%s\n' "$message" | head -n 1)"

errors=()

# Git creates these itself during merges; GitHub's "Merge pull request #N" is parsed by the app.
if [[ "$subject" =~ ^Merge\  ]]; then
  exit 0
fi

types='feat|fix|docs|test|refactor|chore|ci|build|perf'
if ! [[ "$subject" =~ ^($types)(\([a-z0-9-]+\))?!?:\ [^[:space:]].*$ ]]; then
  errors+=("subject must look like 'type(scope): summary' with type one of: ${types//|/, }")
fi
if (( ${#subject} > 72 )); then
  errors+=("subject is ${#subject} characters; keep it to 72 or fewer")
fi
if [[ "$subject" =~ \.$ ]]; then
  errors+=("subject must not end with a full stop")
fi

line_count="$(printf '%s\n' "$message" | wc -l)"
if (( line_count > 1 )); then
  second_line="$(printf '%s\n' "$message" | sed -n 2p)"
  if [[ -n "$second_line" ]]; then
    errors+=("leave a blank line between the subject and the body")
  fi
  line_no=0
  while IFS= read -r line; do
    line_no=$((line_no + 1))
    (( line_no == 1 )) && continue
    if (( ${#line} > 100 )) && ! [[ "$line" =~ https?:// ]]; then
      errors+=("body line $line_no is longer than 100 characters")
    fi
    # Footers: only the ones listed in CONTRIBUTING.md are allowed.
    # Signed-off-by is allowed because Dependabot adds it to every commit.
    if [[ "$line" =~ ^([A-Za-z]+(-[A-Za-z]+)+):\  ]] && [[ "${BASH_REMATCH[1]}" != "Signed-off-by" ]]; then
      errors+=("footer '${BASH_REMATCH[1]}:' is not allowed; use Refs:, Closes:, Fixes: or BREAKING CHANGE:")
    fi
  done <<< "$message"
fi

if (( ${#errors[@]} > 0 )); then
  echo "Commit message rejected:" >&2
  echo "  > $subject" >&2
  for e in "${errors[@]}"; do echo "  - $e" >&2; done
  echo "See CONTRIBUTING.md for the format and examples." >&2
  exit 1
fi
