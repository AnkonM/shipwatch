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

  it.each([
    [50, false, false],
    [51, false, true],
    [250, false, true],
    [300, true, true],
  ])(
    "with %i pending (compare truncated: %s) the note is shown: %s",
    (aheadBy, truncated, shown) => {
      const note = describeDiff({ state: "ahead", aheadBy, level: "warn", truncated }).note;

      // The service page lists at most 50, whether or not GitHub's compare was itself cut off.
      expect(note).toBe(shown ? "Only the oldest 50 are listed" : undefined);
    },
  );
});
