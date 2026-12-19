import { describe, expect, it } from "vitest";
import type { PendingCommit } from "@shipwatch/shared";
import { sha } from "../../test/builders.js";
import { deepFreeze } from "../../test/deepFreeze.js";
import { buildChangelog } from "./changelog.js";

/** A pending commit with `title`; sha and url are irrelevant to the changelog, so they are fixed. */
function pending(title: string, overrides: Partial<PendingCommit> = {}): PendingCommit {
  return {
    sha: sha("c"),
    shortSha: sha("c").slice(0, 7),
    title,
    author: "ankon",
    date: "2025-01-01T00:00:00Z",
    url: "https://github.com/o/r/commit/c",
    prNumbers: [],
    ...overrides,
  };
}

describe("buildChangelog", () => {
  it("says there are no pending changes for empty input", () => {
    expect(buildChangelog([])).toBe("No pending changes.");
  });

  it("orders groups Features, Fixes, Other regardless of input order", () => {
    const out = buildChangelog([pending("chore: c"), pending("fix: b"), pending("feat: a")]);
    expect(out.match(/^## .*$/gm)).toEqual(["## Features", "## Fixes", "## Other"]);
  });

  it("omits groups that have no commits", () => {
    const out = buildChangelog([pending("fix: b")]);
    expect(out).toBe("## Fixes\n- b — ankon");
  });

  it("sorts a group oldest to newest even when input is not", () => {
    const out = buildChangelog([
      pending("feat: new", { date: "2025-03-01T00:00:00Z" }),
      pending("feat: old", { date: "2025-01-01T00:00:00Z" }),
      pending("feat: mid", { date: "2025-02-01T00:00:00Z" }),
    ]);
    expect(out.split("\n").slice(1)).toEqual(["- old — ankon", "- mid — ankon", "- new — ankon"]);
  });

  it("keeps input order for commits with equal dates", () => {
    const out = buildChangelog([pending("feat: first"), pending("feat: second")]);
    expect(out.split("\n").slice(1)).toEqual(["- first — ankon", "- second — ankon"]);
  });

  it("strips scope and breaking marker from the title", () => {
    expect(buildChangelog([pending("feat(api)!: drop v0")])).toBe("## Features\n- drop v0 — ankon");
  });

  it("strips the type prefix in the Other group too", () => {
    expect(buildChangelog([pending("chore(deps): bump x")])).toBe("## Other\n- bump x — ankon");
  });

  it("keeps a non-Conventional title as is in Other", () => {
    expect(buildChangelog([pending("Merge pull request #45 from a/b")])).toBe(
      "## Other\n- Merge pull request #45 from a/b — ankon",
    );
  });

  it("does not repeat a PR number already in the title", () => {
    const out = buildChangelog([pending("feat: x (#12)", { prNumbers: [12] })]);
    expect(out).toBe("## Features\n- x (#12) — ankon");
  });

  it("appends a PR number missing from the title", () => {
    const out = buildChangelog([pending("fix: truncated tit", { prNumbers: [7] })]);
    expect(out).toBe("## Fixes\n- truncated tit (#7) — ankon");
  });

  it("appends several missing PR numbers together", () => {
    const out = buildChangelog([pending("fix: y", { prNumbers: [1, 2] })]);
    expect(out).toBe("## Fixes\n- y (#1, #2) — ankon");
  });

  it("adds no parentheses for a commit without PR numbers", () => {
    expect(buildChangelog([pending("fix: y")])).not.toContain("(");
  });

  it("renders a mixed input exactly", () => {
    const out = buildChangelog(
      deepFreeze([
        pending("chore: tidy", { date: "2025-01-03T00:00:00Z", author: "bo" }),
        pending("fix(ui): flicker (#5)", { date: "2025-01-02T00:00:00Z", prNumbers: [5] }),
        pending("feat!: later", { date: "2025-01-05T00:00:00Z", prNumbers: [9] }),
        pending("feat(api): earlier", { date: "2025-01-04T00:00:00Z" }),
        pending("Merge pull request #9 from a/b", { date: "2025-01-06T00:00:00Z" }),
      ]),
    );
    expect(out).toBe(
      [
        "## Features",
        "- earlier — ankon",
        "- later (#9) — ankon",
        "",
        "## Fixes",
        "- flicker (#5) — ankon",
        "",
        "## Other",
        "- tidy — bo",
        "- Merge pull request #9 from a/b — ankon",
      ].join("\n"),
    );
  });
});

describe("buildChangelog edge cases", () => {
  it("orders commits by instant, not by the text of the date", () => {
    // Protects: dates with different UTC offsets are compared as moments in time.
    const out = buildChangelog([
      pending("feat: second", { date: "2025-01-01T00:30:00Z" }),
      pending("feat: first", { date: "2025-01-01T01:00:00+02:00" }),
    ]);
    expect(out.split("\n").slice(1)).toEqual(["- first — ankon", "- second — ankon"]);
  });

  it("appends only the PR numbers the title does not already mention", () => {
    // Protects: partial de-duplication keeps the missing numbers and drops the repeated one.
    const out = buildChangelog([pending("fix: x (#1)", { prNumbers: [1, 2] })]);
    expect(out).toBe("## Fixes\n- x (#1) (#2) — ankon");
  });
});
