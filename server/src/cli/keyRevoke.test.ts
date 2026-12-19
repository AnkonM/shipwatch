import { describe, expect, it } from "vitest";
import { T0 } from "../../test/builders.js";
import { FakeApiKeyRepo } from "../../test/fakes/apiKeyRepo.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { issueApiKey, prefixOf } from "../services/apiKeys.js";
import { runKeyRevoke } from "./keyRevoke.js";

async function setup() {
  const repo = new FakeApiKeyRepo();
  const clock = new FixedClock(T0);
  const { key } = await issueApiKey(repo, clock, "ci");
  let out = "";
  const deps = { repo, clock, out: { write: (s: string) => void (out += s) } };
  return { repo, deps, key, output: () => out };
}

describe("key:revoke", () => {
  it("revokes the key with that prefix and says which one", async () => {
    const { repo, deps, key, output } = await setup();

    await runKeyRevoke({ prefix: prefixOf(key) }, deps);

    expect(repo.records[0]?.revokedAt).toEqual(T0);
    expect(output()).toContain("ci");
  });

  it("fails clearly for a prefix nothing matches", async () => {
    const { deps, repo } = await setup();

    await expect(runKeyRevoke({ prefix: "sw_nope1" }, deps)).rejects.toThrow(/no active key/i);
    expect(repo.records[0]?.revokedAt).toBeUndefined();
  });

  it("revokes by id", async () => {
    const { repo, deps, output } = await setup();

    await runKeyRevoke({ id: repo.records[0]?.id ?? "" }, deps);

    expect(repo.records[0]?.revokedAt).toEqual(T0);
    expect(output()).toContain("ci");
  });

  it("fails clearly for an id nothing matches", async () => {
    const { deps } = await setup();

    await expect(runKeyRevoke({ id: "missing" }, deps)).rejects.toThrow(/no key with the id/i);
  });

  it("tells the user to use --id when a prefix matches several keys, and revokes none", async () => {
    const { repo, deps } = await setup();
    await repo.create({
      label: "twin",
      prefix: repo.records[0]?.prefix ?? "",
      keyHash: "f".repeat(64),
      createdAt: T0,
    });

    const attempt = runKeyRevoke({ prefix: repo.records[0]?.prefix ?? "" }, deps);

    await expect(attempt).rejects.toThrow(/--id/);
    expect(repo.records.every((r) => r.revokedAt === undefined)).toBe(true);
  });

  it.each([
    { name: "neither", args: {} },
    { name: "both", args: { prefix: "sw_abcde", id: "1" } },
  ])("needs exactly one of --prefix and --id, not $name", async ({ args }) => {
    const { repo, deps } = await setup();

    await expect(runKeyRevoke(args, deps)).rejects.toThrow(/exactly one of --prefix or --id/i);
    expect(repo.records[0]?.revokedAt).toBeUndefined();
  });
});
