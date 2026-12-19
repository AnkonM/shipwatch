import { describe, expect, it } from "vitest";
import { sha } from "../../test/builders.js";
import { isHexPrefix, normalizeSha, shortSha } from "./sha.js";

describe("normalizeSha", () => {
  it("lowercases a valid 40-hex sha", () => {
    expect(normalizeSha(sha("a").toUpperCase())).toBe(sha("a"));
  });

  it.each([
    { name: "rejects a sha shorter than 40 characters", input: "abc1234" },
    { name: "rejects a sha longer than 40 characters", input: `${sha("a")}0` },
    { name: "rejects non-hex characters", input: "g".repeat(40) },
    { name: "rejects an empty string", input: "" },
  ])("$name", ({ input }) => {
    expect(() => normalizeSha(input)).toThrow(/invalid sha/i);
  });
});

describe("shortSha", () => {
  it("returns the first 7 characters", () => {
    expect(shortSha("0123456789abcdef0123456789abcdef01234567")).toBe("0123456");
  });
});

describe("isHexPrefix", () => {
  it.each([
    { name: "accepts 7 hex characters", input: "abc1234", expected: true },
    { name: "accepts 40 hex characters", input: sha("a"), expected: true },
    { name: "accepts uppercase hex", input: "ABCDEF1", expected: true },
    { name: "rejects 6 characters", input: "abc123", expected: false },
    { name: "rejects 41 characters", input: `${sha("a")}0`, expected: false },
    { name: "rejects non-hex characters", input: "abc123g", expected: false },
    { name: "rejects an empty string", input: "", expected: false },
  ])("$name", ({ input, expected }) => {
    expect(isHexPrefix(input)).toBe(expected);
  });
});

describe("normalizeSha edge cases", () => {
  it("lowercases a sha that mixes upper and lower case", () => {
    // Protects: every character is lowercased, not only fully upper-case input.
    expect(normalizeSha(`AbCdEf${sha("a").slice(6)}`)).toBe(`abcdef${sha("a").slice(6)}`);
  });
});
