import type { TimelineEntry } from "@shipwatch/shared";

/** Where the last page ended: the time and id of its last entry. */
export interface TimelineCursor {
  deployedAt: Date;
  id: string;
}

export interface TimelinePage {
  entries: TimelineEntry[];
  /** Pass this back to get the following page; null when there is nothing older. */
  next: TimelineCursor | null;
}

/** Strictly older than the cursor in newest-first order: earlier time, or the same time and a smaller id. */
function isOlder(entry: TimelineEntry, cursor: TimelineCursor): boolean {
  const byTime = entry.deployedAt.getTime() - cursor.deployedAt.getTime();
  return byTime < 0 || (byTime === 0 && entry.id < cursor.id);
}

/**
 * One page of a timeline that is already newest first (`deployedAt` descending, then `id`
 * descending). The cursor carries the id as well as the time, so entries that share a timestamp are
 * never skipped or repeated at a page boundary; it does not need to point at an entry that still
 * exists.
 */
export function pageTimeline(
  newestFirst: readonly TimelineEntry[],
  before: TimelineCursor | null,
  limit: number,
): TimelinePage {
  if (!Number.isInteger(limit) || limit < 1)
    throw new RangeError("limit must be a positive integer");
  // Filters the whole list rather than searching for the cursor: it does not depend on the cursor's
  // entry still existing, and a timeline is bounded by the 90-day window (ADR-0006), so it is small.
  const older = before === null ? newestFirst : newestFirst.filter((e) => isOlder(e, before));
  const entries = older.slice(0, limit);
  const last = entries.at(-1);
  const more = older.length > entries.length;
  return {
    entries,
    next: more && last ? { deployedAt: last.deployedAt, id: last.id } : null,
  };
}
