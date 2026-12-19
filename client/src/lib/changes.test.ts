import { describe, expect, it } from "vitest";
import { validateChanges } from "./changes.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");

describe("validateChanges", () => {
  it("turns local time and minutes into the API's parameters", () => {
    expect(validateChanges({ at: "2026-12-18T09:30", windowMinutes: "120" }, NOW)).toEqual({
      ok: true,
      params: { at: "2026-12-18T09:30:00.000Z", windowMinutes: 120 },
    });
  });

  it("accepts a time equal to now", () => {
    expect(validateChanges({ at: "2026-12-18T12:00", windowMinutes: "120" }, NOW).ok).toBe(true);
  });

  it.each([
    ["", "Enter the incident time"],
    ["2026-12-18T12:01", "The incident time can't be in the future"],
    ["2027-01-01T00:00", "The incident time can't be in the future"],
  ])("rejects the time %j", (at, error) => {
    expect(validateChanges({ at, windowMinutes: "120" }, NOW)).toEqual({
      ok: false,
      field: "at",
      error,
    });
  });

  it.each(["", "0", "1441", "1.5", "abc", "-5"])("rejects %j minutes", (windowMinutes) => {
    expect(validateChanges({ at: "2026-12-18T09:30", windowMinutes }, NOW)).toEqual({
      ok: false,
      field: "windowMinutes",
      error: "Window must be a whole number of minutes from 1 to 1440",
    });
  });

  it.each([
    ["1", 1],
    ["1440", 1440],
  ])("accepts %s minutes", (windowMinutes, expected) => {
    expect(validateChanges({ at: "2026-12-18T09:30", windowMinutes }, NOW)).toMatchObject({
      ok: true,
      params: { windowMinutes: expected },
    });
  });

  it("reports the time first when both are wrong", () => {
    expect(validateChanges({ at: "", windowMinutes: "0" }, NOW)).toMatchObject({ field: "at" });
  });
});
