import type { DiffSummary, PendingCommit } from "@shipwatch/shared";
import { shortSha } from "./sha.js";
import { levelForAhead } from "./staleness.js";
import type { CompareResult, RawCommit } from "./types.js";

const MAX_TITLE_LENGTH = 120;
// One alternation so matches come back ordered by position, whichever pattern produced them.
const PR_REFERENCE = /\(#(\d+)\)|^Merge pull request #(\d+)/g;
// Longer digit runs are not PR numbers (and would lose integer precision).
const MAX_PR_DIGITS = 9;

/** The trimmed first line: both the title and the PR numbers come from it, so they always agree. */
function subjectLine(message: string): string {
  const end = message.indexOf("\n");
  return (end === -1 ? message : message.slice(0, end)).trim();
}

export function extractPrNumbers(message: string): number[] {
  const found = new Set<number>();
  for (const match of subjectLine(message).matchAll(PR_REFERENCE)) {
    // Exactly one of the two groups matched; join() turns the other (undefined) into "".
    const digits = match.slice(1).join("");
    const value = Number(digits);
    if (digits.length <= MAX_PR_DIGITS && value >= 1) found.add(value);
  }
  return [...found];
}

export function toPendingCommit(raw: RawCommit): PendingCommit {
  const line = subjectLine(raw.message);
  // Count and cut by code point, so an emoji is one character and is never split in half.
  const chars = Array.from(line);
  const title =
    chars.length > MAX_TITLE_LENGTH ? `${chars.slice(0, MAX_TITLE_LENGTH - 1).join("")}…` : line;
  return {
    sha: raw.sha,
    shortSha: shortSha(raw.sha),
    title,
    author: raw.author,
    date: raw.date,
    url: raw.url,
    prNumbers: extractPrNumbers(raw.message),
  };
}

/** `cmp` is compare(base = target env sha, head = source env sha). */
export function summarizeCompare(
  cmp: CompareResult,
  cfg: { warn: number; stale: number },
): DiffSummary {
  switch (cmp.status) {
    case "identical":
      return { state: "in_sync", level: "ok" };
    case "ahead":
      return {
        state: "ahead",
        aheadBy: cmp.aheadBy,
        level: levelForAhead(cmp.aheadBy, cfg),
        truncated: cmp.totalCommits > cmp.commits.length,
      };
    case "behind":
      return { state: "target_ahead", targetAheadBy: cmp.behindBy, level: "warn" };
    case "diverged":
      return {
        state: "diverged",
        aheadBy: cmp.aheadBy,
        targetAheadBy: cmp.behindBy,
        level: "warn",
      };
    default:
      // GitHub may add statuses; degrade rather than throw.
      return { state: "unknown", level: "none" };
  }
}
