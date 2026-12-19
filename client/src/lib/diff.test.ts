import { describe, expect, it } from "vitest";
import type { DiffSummary } from "../api/types.js";
import { describeDiff } from "./diff.js";

describe("describeDiff", () => {
  it.each<[string, DiffSummary, string, string]>([
    ["in_sync", { state: "in_sync", level: "ok" }, "In sync", "in sync"],
    [
      "ahead",
      { state: "ahead", aheadBy: 14, level: "warn", truncated: false },
      "Ahead",
      "14 ahead",
    ],
    [
      "ahead by one",
      { state: "ahead", aheadBy: 1, level: "ok", truncated: false },
      "Ahead",
      "1 ahead",
    ],
    [
      "target_ahead",
      { state: "target_ahead", targetAheadBy: 2, level: "warn" },
      "Target ahead",
      "target has 2 commits not in the source",
    ],
    [
      "diverged",
      { state: "diverged", aheadBy: 3, targetAheadBy: 2, level: "warn" },
      "Diverged",
      "3 ahead, target has 2 of its own",
    ],
    ["unknown", { state: "unknown", level: "none" }, "Unknown", "one side has no deploy yet"],
    [
      "unavailable",
      { state: "unavailable", level: "none" },
      "Unavailable",
      "GitHub unavailable, showing what we have",
    ],
  ])("describes %s", (_name, diff, badge, summary) => {
    expect(describeDiff(diff)).toMatchObject({ badge, summary });
  });

  it("carries the diff's level so the badge colour and icon follow it", () => {
    expect(
      describeDiff({ state: "ahead", aheadBy: 30, level: "stale", truncated: true }).level,
    ).toBe("stale");
  });

  it("adds a note only when the pending list is truncated", () => {
    const truncated = describeDiff({
      state: "ahead",
      aheadBy: 80,
      level: "stale",
      truncated: true,
    });
    const whole = describeDiff({ state: "ahead", aheadBy: 8, level: "ok", truncated: false });

    expect(truncated.note).toBe("Only the oldest 50 are listed");
    expect(whole.note).toBeUndefined();
  });
});
