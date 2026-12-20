import type { Level, TimelineKind } from "../api/types.js";
import type { IconName } from "../components/Icon.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function plural(n: number, unit: string): string {
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

/** "3 hours ago". `now` is a parameter so the result never depends on the real clock. */
export function relativeTime(now: Date, date: Date | string): string {
  const elapsed = now.getTime() - new Date(date).getTime();
  // Under a minute, or a little ahead of us because the deploying machine's clock runs fast.
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return plural(Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < DAY) return plural(Math.floor(elapsed / HOUR), "hour");
  return plural(Math.floor(elapsed / DAY), "day");
}

export function shortSha(sha: string): string {
  return sha.slice(0, 7);
}

/** Text and an icon per level: the symbol differs, so meaning never rests on colour alone. */
export function levelPresentation(level: Level): { label: string; icon: IconName } {
  switch (level) {
    case "ok":
      return { label: "OK", icon: "check" };
    case "warn":
      return { label: "Warning", icon: "arrow-up" };
    case "stale":
      return { label: "Stale", icon: "alert" };
    case "none":
      return { label: "No data", icon: "circle-dashed" };
  }
}

/**
 * Turns the value of an `<input type="datetime-local">` (local time, no zone) into the ISO
 * instant the API expects. Null for anything the browser could not have produced.
 */
export function datetimeLocalToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Rollback and failed carry both words and a symbol, so they stand out without colour. */
export function kindPresentation(kind: TimelineKind): { label: string; icon: IconName } {
  switch (kind) {
    case "deploy":
      return { label: "Deploy", icon: "arrow-up" };
    case "redeploy":
      return { label: "Redeploy", icon: "refresh" };
    case "rollback":
      return { label: "Rollback", icon: "undo" };
    case "failed":
      return { label: "Failed", icon: "alert" };
  }
}
