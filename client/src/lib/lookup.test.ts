import { describe, expect, it } from "vitest";
import { validateLookup } from "./lookup.js";

describe("validateLookup", () => {
  it.each([
    ["pr", "", "Enter a PR number"],
    ["pr", "   ", "Enter a PR number"],
    ["sha", "", "Enter a commit SHA"],
    ["pr", "abc", "PR number must be a whole number, like 123"],
    ["pr", "12.5", "PR number must be a whole number, like 123"],
    ["pr", "-3", "PR number must be a whole number, like 123"],
    ["pr", "0", "PR number must be a whole number, like 123"],
    ["pr", "1000000000", "PR number must be a whole number, like 123"],
    ["sha", "abc12", "SHA must be 7 to 40 hex characters (0-9, a-f)"],
    ["sha", "xyz1234", "SHA must be 7 to 40 hex characters (0-9, a-f)"],
    ["sha", "a".repeat(41), "SHA must be 7 to 40 hex characters (0-9, a-f)"],
  ] as const)("rejects %s %j", (mode, value, error) => {
    expect(validateLookup(mode, value)).toEqual({ ok: false, error });
  });

  it.each([
    ["123", 123],
    [" 42 ", 42],
    ["#7", 7],
    ["999999999", 999_999_999],
  ])("accepts PR %j as %i", (value, pr) => {
    expect(validateLookup("pr", value)).toEqual({ ok: true, lookup: { pr } });
  });

  it.each([
    ["abc1234", "abc1234"],
    [" ABC1234 ", "abc1234"],
    ["a".repeat(40), "a".repeat(40)],
  ])("accepts sha %j as %s", (value, sha) => {
    expect(validateLookup("sha", value)).toEqual({ ok: true, lookup: { sha } });
  });
});
