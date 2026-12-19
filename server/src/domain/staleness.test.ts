import { describe, expect, it } from "vitest";
import { deepFreeze } from "../../test/deepFreeze.js";
import { T0 } from "../../test/builders.js";
import { assessAge, levelForAhead } from "./staleness.js";

const DAY_MS = 86_400_000;
const ageCfg = { warnDays: 3, staleDays: 7 };
const aheadCfg = { warn: 10, stale: 25 };

/** A deploy time that is `days` (fractional allowed) before T0, the injected "now". */
function deployedDaysBeforeT0(days: number): Date {
  return new Date(T0.getTime() - days * DAY_MS);
}

describe("assessAge", () => {
  it.each([
    { name: "marks a fresh deploy as ok", days: 0.5, level: "ok" },
    { name: "marks exactly 3 days old as warn", days: 3, level: "warn" },
    { name: "marks a deploy between the thresholds as warn", days: 5, level: "warn" },
    { name: "marks exactly 7 days old as stale", days: 7, level: "stale" },
  ])("$name", ({ days, level }) => {
    expect(assessAge(deployedDaysBeforeT0(days), T0, ageCfg).level).toBe(level);
  });

  it("reports zero days and ok when the deploy is after now (clock skew)", () => {
    const future = new Date(T0.getTime() + 5 * DAY_MS);
    expect(assessAge(future, T0, ageCfg)).toEqual({ days: 0, level: "ok" });
  });

  it("floors days to one decimal so the display cannot cross a boundary", () => {
    expect(assessAge(deployedDaysBeforeT0(2.96), T0, ageCfg)).toEqual({ days: 2.9, level: "ok" });
  });

  it("decides the level from the exact age, not the floored days", () => {
    // 1 ms short of 3 days displays as 2.9 and must still be ok.
    const almost = new Date(T0.getTime() - 3 * DAY_MS + 1);
    expect(assessAge(almost, T0, ageCfg)).toEqual({ days: 2.9, level: "ok" });
  });

  it("does not mutate its inputs", () => {
    const deployedAt = deepFreeze(deployedDaysBeforeT0(4));
    expect(() => assessAge(deployedAt, T0, deepFreeze({ ...ageCfg }))).not.toThrow();
  });
});

describe("levelForAhead", () => {
  it.each([
    { name: "marks nothing ahead as ok", aheadBy: 0, level: "ok" },
    { name: "marks 9 commits ahead as ok", aheadBy: 9, level: "ok" },
    { name: "marks exactly 10 commits ahead as warn", aheadBy: 10, level: "warn" },
    { name: "marks 24 commits ahead as warn", aheadBy: 24, level: "warn" },
    { name: "marks exactly 25 commits ahead as stale", aheadBy: 25, level: "stale" },
  ])("$name", ({ aheadBy, level }) => {
    expect(levelForAhead(aheadBy, aheadCfg)).toBe(level);
  });

  it("does not mutate its config", () => {
    expect(() => levelForAhead(3, deepFreeze({ ...aheadCfg }))).not.toThrow();
  });
});
