import { describe, expect, it } from "vitest";
import { parseSeedArgs } from "./args.js";
import { SeedError } from "./plan.js";

const NOW = new Date("2026-12-18T12:34:56.789Z");

describe("parseSeedArgs", () => {
  it("defaults to this project's own repository and the start of the current hour", () => {
    expect(parseSeedArgs({}, NOW)).toEqual({
      repo: "ankonm/shipwatch",
      anchor: new Date("2026-12-18T12:00:00.000Z"),
    });
  });

  it("gives the same anchor to every run within one hour, so reruns match", () => {
    const later = new Date("2026-12-18T12:59:59.999Z");

    expect(parseSeedArgs({}, later).anchor).toEqual(parseSeedArgs({}, NOW).anchor);
  });

  it("takes the repo from --repo and lowercases it", () => {
    expect(parseSeedArgs({ repo: "Acme/Shop-API" }, NOW).repo).toBe("acme/shop-api");
  });

  it.each(["acme", "acme/", "/shop", "acme/shop/api", "ac me/shop", ""])(
    "rejects %j as a repo, and says what a repo looks like",
    (repo) => {
      expect(() => parseSeedArgs({ repo }, NOW)).toThrow(SeedError);
      expect(() => parseSeedArgs({ repo }, NOW)).toThrow(/owner\/name/);
    },
  );

  it("takes a fixed anchor from --now, exactly as given", () => {
    const anchor = parseSeedArgs({ now: "2026-12-01T08:30:00Z" }, NOW).anchor;

    expect(anchor).toEqual(new Date("2026-12-01T08:30:00.000Z"));
  });

  it.each(["yesterday", "2026-13-01T00:00:00Z", "2026-12-01", ""])("rejects %j as --now", (now) => {
    expect(() => parseSeedArgs({ now }, NOW)).toThrow(/--now/);
  });

  it("refuses a --now in the future, which ingest would reject", () => {
    expect(() => parseSeedArgs({ now: "2026-12-18T13:00:00Z" }, NOW)).toThrow(/future/);
  });

  it("accepts a --now equal to the current time", () => {
    expect(() => parseSeedArgs({ now: NOW.toISOString() }, NOW)).not.toThrow();
  });
});
