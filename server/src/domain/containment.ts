/**
 * Whether a commit is in an environment's history, from GitHub's
 * compare(base = target commit, head = environment's deployed sha) status.
 * Returns null for a status we do not recognise so callers can degrade instead of guessing.
 */
export function isContained(status: string): boolean | null {
  switch (status) {
    // Head (the env sha) is ahead of or equal to the target commit, so the commit is in its history.
    case "ahead":
    case "identical":
      return true;
    case "behind":
    case "diverged":
      return false;
    default:
      return null;
  }
}
