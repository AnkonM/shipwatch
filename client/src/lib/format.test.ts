import { describe, expect, it } from "vitest";
import {
  datetimeLocalToIso,
  kindPresentation,
  levelPresentation,
  relativeTime,
  shortSha,
} from "./format.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");

describe("relativeTime", () => {
  it.each([
    ["2026-12-18T12:00:00.000Z", "just now"],
    ["2026-12-18T11:59:30.000Z", "just now"],
    ["2026-12-18T12:00:30.000Z", "just now"],
    ["2026-12-18T11:59:00.000Z", "1 minute ago"],
    ["2026-12-18T11:15:00.000Z", "45 minutes ago"],
    ["2026-12-18T11:00:00.000Z", "1 hour ago"],
    ["2026-12-18T01:00:00.000Z", "11 hours ago"],
    ["2026-12-17T12:00:00.000Z", "1 day ago"],
    ["2026-12-08T12:00:00.000Z", "10 days ago"],
    ["2026-09-18T12:00:00.000Z", "91 days ago"],
  ])("describes %s as %s", (iso, expected) => {
    expect(relativeTime(NOW, new Date(iso))).toBe(expected);
  });

  it("accepts an ISO string as well as a Date", () => {
    expect(relativeTime(NOW, "2026-12-18T11:00:00.000Z")).toBe("1 hour ago");
  });

  it("treats a time slightly ahead of now as just now, because clocks differ", () => {
    expect(relativeTime(NOW, new Date("2026-12-18T12:04:00.000Z"))).toBe("just now");
  });
});

describe("shortSha", () => {
  it("keeps the first 7 characters", () => {
    expect(shortSha("9fceb02aa11bb22cc33dd44ee55ff66aa77bb88c")).toBe("9fceb02");
  });

  it("leaves an already short value alone", () => {
    expect(shortSha("abc")).toBe("abc");
  });
});

describe("levelPresentation", () => {
  it.each([
    ["ok", "OK"],
    ["warn", "Warning"],
    ["stale", "Stale"],
    ["none", "No data"],
  ] as const)("labels %s as %s", (level, label) => {
    expect(levelPresentation(level).label).toBe(label);
  });

  it("gives every level its own icon, so colour is never the only signal", () => {
    const icons = (["ok", "warn", "stale", "none"] as const).map((l) => levelPresentation(l).icon);

    expect(new Set(icons).size).toBe(4);
  });
});

describe("datetimeLocalToIso", () => {
  it("reads the value as local time (UTC in tests) and returns an ISO string", () => {
    expect(datetimeLocalToIso("2026-12-18T09:30")).toBe("2026-12-18T09:30:00.000Z");
  });

  it("accepts seconds", () => {
    expect(datetimeLocalToIso("2026-12-18T09:30:15")).toBe("2026-12-18T09:30:15.000Z");
  });

  it.each(["", "not a date", "2026-13-45T99:99"])("returns null for %j", (value) => {
    expect(datetimeLocalToIso(value)).toBeNull();
  });
});

describe("kindPresentation", () => {
  it.each([
    ["deploy", "Deploy"],
    ["redeploy", "Redeploy"],
    ["rollback", "Rollback"],
    ["failed", "Failed"],
  ] as const)("labels %s as %s", (kind, label) => {
    expect(kindPresentation(kind).label).toBe(label);
  });

  it("gives every kind its own icon, so a rollback is never marked by colour alone", () => {
    const icons = (["deploy", "redeploy", "rollback", "failed"] as const).map(
      (k) => kindPresentation(k).icon,
    );

    expect(new Set(icons).size).toBe(4);
  });
});
