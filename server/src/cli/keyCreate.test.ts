import { describe, expect, it } from "vitest";
import { T0 } from "../../test/builders.js";
import { FakeApiKeyRepo } from "../../test/fakes/apiKeyRepo.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { API_KEY_PATTERN, hashApiKey } from "../services/apiKeys.js";
import { runKeyCreate } from "./keyCreate.js";

function setup() {
  const repo = new FakeApiKeyRepo();
  let out = "";
  const deps = { repo, clock: new FixedClock(T0), out: { write: (s: string) => void (out += s) } };
  return { repo, deps, output: () => out };
}

describe("key:create", () => {
  it("prints the new key exactly once", async () => {
    const { deps, output } = setup();

    await runKeyCreate({ label: "ci" }, deps);

    const keys = output().match(/sw_[A-Za-z0-9_-]{43}/g) ?? [];
    expect(keys).toHaveLength(1);
    expect(keys[0]).toMatch(API_KEY_PATTERN);
  });

  it("stores the hash of the printed key and never the key", async () => {
    const { repo, deps, output } = setup();

    await runKeyCreate({ label: "ci" }, deps);

    const printed = output().match(/sw_[A-Za-z0-9_-]{43}/)?.[0] ?? "";
    expect(repo.records[0]?.keyHash).toBe(hashApiKey(printed));
    expect(JSON.stringify(repo.records)).not.toContain(printed);
  });

  it("tells the user it will not be shown again", async () => {
    const { deps, output } = setup();

    await runKeyCreate({ label: "ci" }, deps);

    expect(output()).toMatch(/only time|shown once|cannot be shown again/i);
  });

  it("names the label and the prefix to revoke it by", async () => {
    const { repo, deps, output } = setup();

    await runKeyCreate({ label: "deploy bot" }, deps);

    expect(output()).toContain("deploy bot");
    expect(output()).toContain(repo.records[0]?.prefix ?? "missing");
  });

  it("rejects a bad label before printing or storing anything", async () => {
    const { repo, deps, output } = setup();

    await expect(runKeyCreate({ label: "" }, deps)).rejects.toThrow(/label/i);
    expect(output()).toBe("");
    expect(repo.records).toHaveLength(0);
  });
});
