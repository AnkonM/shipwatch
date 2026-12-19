import { describe, expect, it } from "vitest";
import { aCommit, aCompare, sha } from "../../test/builders.js";
import { deepFreeze } from "../../test/deepFreeze.js";
import type { CompareResult } from "./types.js";
import { extractPrNumbers, summarizeCompare, toPendingCommit } from "./pending.js";

const cfg = { warn: 10, stale: 25 };

describe("extractPrNumbers", () => {
  it.each([
    { name: "reads a squash-merge suffix", message: "feat: x (#123)", expected: [123] },
    {
      name: "reads a merge-commit subject",
      message: "Merge pull request #45 from a/b",
      expected: [45],
    },
    { name: "reads several numbers in order", message: "fix (#1) and (#2)", expected: [1, 2] },
    {
      name: "ignores numbers after the first line",
      message: "fix (#7)\n\nbody (#8)",
      expected: [7],
    },
    { name: "returns nothing when there is no number", message: "no number", expected: [] },
    { name: "ignores #0", message: "(#0)", expected: [] },
    { name: "removes duplicates", message: "(#123)(#123)", expected: [123] },
    { name: "reads a number inside a revert subject", message: 'Revert "x (#5)"', expected: [5] },
    { name: "ignores digit runs longer than 9", message: "(#12345678901)", expected: [] },
  ])("$name", ({ message, expected }) => {
    expect(extractPrNumbers(message)).toEqual(expected);
  });

  it("orders numbers by position across both patterns", () => {
    expect(extractPrNumbers("Merge pull request #45 from a/b (#3)")).toEqual([45, 3]);
  });
});

describe("toPendingCommit", () => {
  it("uses the first 7 characters of the sha as shortSha", () => {
    const raw = aCommit({ sha: sha("c1") });
    expect(toPendingCommit(raw).shortSha).toBe(sha("c1").slice(0, 7));
  });

  it("takes the trimmed first line as the title", () => {
    const raw = aCommit({ message: "  feat: add (#9)  \n\nlong body" });
    expect(toPendingCommit(raw).title).toBe("feat: add (#9)");
  });

  it("keeps a 120-character title untouched", () => {
    const title = "x".repeat(120);
    expect(toPendingCommit(aCommit({ message: title })).title).toBe(title);
  });

  it("truncates a 121-character title to 120 characters including the ellipsis", () => {
    const title = toPendingCommit(aCommit({ message: "x".repeat(121) })).title;
    expect(title).toBe(`${"x".repeat(119)}…`);
    expect(title).toHaveLength(120);
  });

  it("collects PR numbers from the message", () => {
    expect(toPendingCommit(aCommit({ message: "fix (#4)" })).prNumbers).toEqual([4]);
  });

  it("passes sha, author, date and url through", () => {
    const raw = aCommit();
    expect(toPendingCommit(raw)).toMatchObject({
      sha: raw.sha,
      author: raw.author,
      date: raw.date,
      url: raw.url,
    });
  });

  it("does not mutate its input", () => {
    expect(() => toPendingCommit(deepFreeze(aCommit()))).not.toThrow();
  });
});

describe("summarizeCompare", () => {
  it("summarizes identical commits as in_sync", () => {
    const cmp = aCompare({ status: "identical", aheadBy: 0, totalCommits: 0, commits: [] });
    expect(summarizeCompare(cmp, cfg)).toEqual({ state: "in_sync", level: "ok" });
  });

  it("summarizes ahead with the count and level from the thresholds", () => {
    const cmp = aCompare({ status: "ahead", aheadBy: 10 });
    expect(summarizeCompare(cmp, cfg)).toEqual({
      state: "ahead",
      aheadBy: 10,
      level: "warn",
      truncated: false,
    });
  });

  it("flags ahead as truncated when GitHub returned fewer commits than the total", () => {
    const cmp = aCompare({ status: "ahead", aheadBy: 300, totalCommits: 300 });
    expect(summarizeCompare(cmp, cfg)).toMatchObject({ state: "ahead", truncated: true });
  });

  it("summarizes behind as target_ahead with warn", () => {
    const cmp = aCompare({ status: "behind", aheadBy: 0, behindBy: 4, commits: [] });
    expect(summarizeCompare(cmp, cfg)).toEqual({
      state: "target_ahead",
      targetAheadBy: 4,
      level: "warn",
    });
  });

  it("summarizes diverged with both counts and warn", () => {
    const cmp = aCompare({ status: "diverged", aheadBy: 2, behindBy: 3 });
    expect(summarizeCompare(cmp, cfg)).toEqual({
      state: "diverged",
      aheadBy: 2,
      targetAheadBy: 3,
      level: "warn",
    });
  });

  it("summarizes an unexpected status as unknown", () => {
    // GitHub may add statuses; we must not throw on them.
    const cmp = aCompare({ status: "renamed" as unknown as CompareResult["status"] });
    expect(summarizeCompare(cmp, cfg)).toEqual({ state: "unknown", level: "none" });
  });

  it("does not mutate its input", () => {
    expect(() => summarizeCompare(deepFreeze(aCompare()), deepFreeze({ ...cfg }))).not.toThrow();
  });
});

describe("extractPrNumbers edge cases", () => {
  it.each([
    // Protects: the 9-digit upper bound of the accepted range is inclusive.
    { name: "accepts the largest 9-digit number", message: "(#999999999)", expected: [999999999] },
    // Protects: the first 10-digit run is already out of range.
    { name: "ignores a 10-digit number", message: "(#1000000000)", expected: [] },
    // Protects: only the parenthesised form counts, so issue-style mentions are not PRs.
    { name: "ignores a bare #number without parentheses", message: "fix #12", expected: [] },
    // Protects: the merge-commit pattern is anchored to the start of the subject.
    {
      name: "ignores a merge-commit phrase that is not at the start",
      message: "Revert Merge pull request #45 from a/b",
      expected: [],
    },
    // Protects: order of appearance, not numeric order.
    {
      name: "keeps appearance order rather than sorting",
      message: "feat (#9) (#2)",
      expected: [9, 2],
    },
    // Protects: one out-of-range number does not hide valid ones around it.
    {
      name: "skips an oversized number and still reads the others",
      message: "(#5) (#12345678901) (#6)",
      expected: [5, 6],
    },
  ])("$name", ({ message, expected }) => {
    expect(extractPrNumbers(message)).toEqual(expected);
  });
});

describe("extractPrNumbers digit-run rule", () => {
  it("ignores a zero-padded number longer than 9 digits even though its value is small", () => {
    // docs/04: longer digit runs are ignored; the run length is checked before the value.
    expect(extractPrNumbers("fix (#0000000001)")).toEqual([]);
  });
});

describe("extractPrNumbers reads the same line as the title", () => {
  it("reads a merge-commit subject that has leading whitespace", () => {
    // The title is the trimmed first line, so the PR number must come from that same line.
    expect(extractPrNumbers("  Merge pull request #45 from a/b")).toEqual([45]);
  });

  it("gives a padded merge commit the PR number its title shows", () => {
    const pending = toPendingCommit(
      aCommit({ message: "\tMerge pull request #45 from a/b\n\nbody" }),
    );
    expect(pending.title).toBe("Merge pull request #45 from a/b");
    expect(pending.prNumbers).toEqual([45]);
  });
});

describe("toPendingCommit edge cases", () => {
  it("measures the title length after trimming whitespace", () => {
    // Protects: padding around a 120-character title must not trigger truncation.
    const title = "x".repeat(120);
    expect(toPendingCommit(aCommit({ message: `  ${title}  ` })).title).toBe(title);
  });

  it("never cuts an emoji in half when truncating", () => {
    // Bug reported by Code0 Test Writer: slicing UTF-16 units left a lone surrogate before the "…".
    const title = toPendingCommit(aCommit({ message: `${"x".repeat(118)}😀yyy` })).title;
    expect(title).toBe(`${"x".repeat(118)}😀…`);
    // \p{Cs} matches only an unpaired surrogate in a "u" regex.
    expect(title).not.toMatch(/\p{Cs}/u);
  });

  it("counts an emoji as one character toward the 120 limit", () => {
    // 119 letters + 1 emoji is 120 characters (121 UTF-16 units), so nothing is cut.
    const message = `${"x".repeat(119)}😀`;
    expect(toPendingCommit(aCommit({ message })).title).toBe(message);
  });

  it("still collects a PR number that sits in the truncated part of the title", () => {
    // Protects: PR numbers come from the full first line, not from the shortened title.
    const raw = aCommit({ message: `${"x".repeat(130)} (#77)` });
    expect(toPendingCommit(raw).prNumbers).toEqual([77]);
  });
});
