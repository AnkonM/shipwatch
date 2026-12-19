import { describe, expect, it } from "vitest";
import { isContained } from "./containment.js";

describe("isContained", () => {
  it.each([
    { status: "ahead", expected: true },
    { status: "identical", expected: true },
    { status: "behind", expected: false },
    { status: "diverged", expected: false },
    { status: "unknown", expected: null },
    { status: "", expected: null },
  ])("returns $expected for compare status '$status'", ({ status, expected }) => {
    expect(isContained(status)).toBe(expected);
  });
});
