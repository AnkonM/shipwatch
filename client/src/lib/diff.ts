import type { DiffSummary, Level } from "../api/types.js";

/** The server lists at most this many pending commits per promotion (docs/03). */
const PENDING_LIST_LIMIT = 50;

export interface DiffDescription {
  /** Short text for the badge. */
  badge: string;
  /** What the badge is about, e.g. "14 ahead". */
  summary: string;
  level: Level;
  note?: string;
}

/** Words for a diff state. Every state has its own text, so no state hangs on colour alone. */
export function describeDiff(diff: DiffSummary): DiffDescription {
  switch (diff.state) {
    case "in_sync":
      return { badge: "In sync", summary: "in sync", level: diff.level };
    case "ahead":
      return {
        badge: "Ahead",
        summary: `${diff.aheadBy} ahead`,
        level: diff.level,
        // The service page lists at most 50, whatever the compare returned. `diff.truncated` is
        // only about GitHub's own cap (250), so it would miss 51 to 250 pending commits.
        ...(diff.aheadBy > PENDING_LIST_LIMIT && { note: "Only the oldest 50 are listed" }),
      };
    case "target_ahead":
      return {
        badge: "Target ahead",
        summary: `target has ${diff.targetAheadBy} commits not in the source`,
        level: diff.level,
      };
    case "diverged":
      return {
        badge: "Diverged",
        summary: `${diff.aheadBy} ahead, target has ${diff.targetAheadBy} of its own`,
        level: diff.level,
      };
    case "unknown":
      return { badge: "Unknown", summary: "one side has no deploy yet", level: diff.level };
    case "unavailable":
      return {
        badge: "Unavailable",
        summary: "GitHub unavailable, showing what we have",
        level: diff.level,
      };
  }
}
