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
});
