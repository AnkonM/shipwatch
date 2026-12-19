import type { TimelineEntry } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aFact, minutesAfterT0, sha } from "../../test/builders.js";
import { deepFreeze } from "../../test/deepFreeze.js";
import { pageTimeline, type TimelineCursor } from "./pagination.js";

/** An entry `minute` minutes after T0; the list passed to pageTimeline is newest first. */
function entry(id: string, minute: number): TimelineEntry {
  return { ...aFact({ id, sha: sha(id), deployedAt: minutesAfterT0(minute) }), kind: "deploy" };
}
const cursorOf = (e: TimelineEntry): TimelineCursor => ({ deployedAt: e.deployedAt, id: e.id });
const ids = (entries: readonly TimelineEntry[]) => entries.map((e) => e.id);

// Newest first: deployedAt descending, then id descending (the exact reverse of deriveTimeline).
const FIVE = [entry("e", 5), entry("d", 4), entry("c", 3), entry("b", 2), entry("a", 1)];

describe("pageTimeline: first page", () => {
  it.each([
    { name: "fewer than the limit", limit: 3, expected: ["e", "d", "c"], hasNext: true },
    {
      name: "exactly the whole list",
      limit: 5,
      expected: ["e", "d", "c", "b", "a"],
      hasNext: false,
    },
    {
      name: "a limit larger than the list",
      limit: 200,
      expected: ["e", "d", "c", "b", "a"],
      hasNext: false,
    },
    { name: "a limit of one", limit: 1, expected: ["e"], hasNext: true },
  ])("returns the newest entries for $name", ({ limit, expected, hasNext }) => {
    const page = pageTimeline(deepFreeze([...FIVE]), null, limit);

    expect(ids(page.entries)).toEqual(expected);
    expect(page.next !== null).toBe(hasNext);
  });

  it("points the next cursor at the last entry returned", () => {
    const page = pageTimeline(FIVE, null, 2);

    expect(page.next).toEqual({ deployedAt: minutesAfterT0(4), id: "d" });
  });

  it("is empty for an empty list", () => {
    expect(pageTimeline([], null, 10)).toEqual({ entries: [], next: null });
  });
});

describe("pageTimeline: after a cursor", () => {
  it("returns only entries older than the cursor, never the cursor's own entry", () => {
    const page = pageTimeline(FIVE, cursorOf(FIVE[1]!), 10);

    expect(ids(page.entries)).toEqual(["c", "b", "a"]);
  });

  it("is empty, with no next cursor, after the oldest entry", () => {
    expect(pageTimeline(FIVE, cursorOf(FIVE[4]!), 10)).toEqual({ entries: [], next: null });
  });

  it("returns everything for a cursor newer than every entry", () => {
    const page = pageTimeline(FIVE, { deployedAt: minutesAfterT0(99), id: "z" }, 10);

    expect(ids(page.entries)).toEqual(["e", "d", "c", "b", "a"]);
  });

  it("still works when the cursor's entry is no longer in the list", () => {
    const page = pageTimeline(FIVE, { deployedAt: minutesAfterT0(3), id: "cc" }, 10);

    expect(ids(page.entries)).toEqual(["c", "b", "a"]);
  });
});

describe("pageTimeline: entries that share a time", () => {
  const SAME = [entry("e", 3), entry("d", 3), entry("c", 3), entry("b", 2), entry("a", 1)];

  it("neither skips nor repeats them across a page boundary", () => {
    const first = pageTimeline(SAME, null, 2);
    const second = pageTimeline(SAME, first.next, 2);
    const third = pageTimeline(SAME, second.next, 2);

    expect(ids(first.entries)).toEqual(["e", "d"]);
    expect(ids(second.entries)).toEqual(["c", "b"]);
    expect(ids(third.entries)).toEqual(["a"]);
    expect(third.next).toBeNull();
  });

  it("compares ids as text, like the timeline's own ordering does", () => {
    // As text "9" sorts after "10", so newest first is 9 then 10.
    const entries = [entry("9", 1), entry("10", 1)];

    const page = pageTimeline(entries, cursorOf(entries[0]!), 5);

    expect(ids(page.entries)).toEqual(["10"]);
  });
});

describe("pageTimeline: walking the whole list", () => {
  it.each([1, 2, 3, 4, 5, 6])("visits every entry exactly once with a page size of %i", (size) => {
    const seen: string[] = [];
    let cursor: TimelineCursor | null = null;
    for (let guard = 0; guard < 20; guard++) {
      const page = pageTimeline(FIVE, cursor, size);
      seen.push(...ids(page.entries));
      if (page.next === null) break;
      cursor = page.next;
    }

    expect(seen).toEqual(["e", "d", "c", "b", "a"]);
  });
});

describe("pageTimeline: input", () => {
  it("does not change the list it is given", () => {
    const frozen = deepFreeze([...FIVE]);

    expect(() => pageTimeline(frozen, cursorOf(frozen[0]!), 2)).not.toThrow();
  });

  it.each([0, -1, 1.5, Number.NaN])("refuses a limit of %s", (limit) => {
    expect(() => pageTimeline(FIVE, null, limit)).toThrow(RangeError);
    expect(() => pageTimeline(FIVE, null, limit)).toThrow(/positive integer/);
  });
});
