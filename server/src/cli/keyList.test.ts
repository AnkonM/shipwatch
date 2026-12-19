import { describe, expect, it } from "vitest";
import { T0 } from "../../test/builders.js";
import { FakeApiKeyRepo } from "../../test/fakes/apiKeyRepo.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { issueApiKey } from "../services/apiKeys.js";
import { runKeyList } from "./keyList.js";

function setup() {
  const repo = new FakeApiKeyRepo();
  const clock = new FixedClock(T0);
  let out = "";
  const deps = { repo, clock, out: { write: (s: string) => void (out += s) } };
  return { repo, clock, deps, output: () => out };
}

describe("key:list", () => {
  it("says so when there are no keys", async () => {
    const { deps, output } = setup();

    await runKeyList(deps);

    expect(output()).toMatch(/no api keys/i);
  });

  it("prints id, label, prefix, created, last used and status for each key", async () => {
    const { repo, clock, deps, output } = setup();
    const { prefix } = await issueApiKey(repo, clock, "deploy bot");
    await repo.touch(repo.records[0]?.id ?? "", new Date("2026-12-18T09:30:00.000Z"));

    await runKeyList(deps);

    const [header, row] = output().trim().split("\n");
    expect(header?.split(/\s{2,}/)).toEqual([
      "ID",
      "LABEL",
      "PREFIX",
      "CREATED",
      "LAST USED",
      "STATUS",
    ]);
    expect(row?.split(/\s{2,}/)).toEqual([
      repo.records[0]?.id,
      "deploy bot",
      prefix,
      T0.toISOString(),
      "2026-12-18T09:30:00.000Z",
      "active",
    ]);
  });

  it("shows never for a key that was not used, and revoked for a revoked one", async () => {
    const { repo, clock, deps, output } = setup();
    await issueApiKey(repo, clock, "old");
    await repo.revoke(repo.records[0]?.id ?? "", T0);

    await runKeyList(deps);

    expect(output()).toContain("never");
    expect(output()).toContain("revoked");
  });

  it("never prints a key or a hash", async () => {
    const { repo, clock, deps, output } = setup();
    const { key } = await issueApiKey(repo, clock, "ci");

    await runKeyList(deps);

    expect(output()).not.toContain(key);
    expect(output()).not.toContain(repo.records[0]?.keyHash ?? "missing");
    expect(output()).not.toMatch(/sw_[A-Za-z0-9_-]{43}/);
    expect(output()).not.toMatch(/[0-9a-f]{64}/);
  });
});
