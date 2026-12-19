import { describe, expect, it } from "vitest";
import { aConfig, aDeployment, sha } from "../../test/builders.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { HISTORY_WINDOW_DAYS, loadEnvironments, loadFacts } from "./history.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

describe("loadFacts", () => {
  it("uses a 90-day window (ADR-0006)", () => {
    expect(HISTORY_WINDOW_DAYS).toBe(90);
  });

  it("includes an event exactly 90 days old and leaves out an older failed one", async () => {
    const repo = new FakeDeploymentsRepo();
    await repo.insert(aDeployment({ sha: sha("1"), deployedAt: daysAgo(90) }));
    await repo.insert(
      aDeployment({
        sha: sha("2"),
        status: "failed",
        deployedAt: new Date(daysAgo(90).getTime() - 1),
      }),
    );

    const facts = await loadFacts(repo, "api", NOW);

    expect(facts.map((f) => f.sha)).toEqual([sha("1")]);
  });

  it("still returns an environment's latest success when it is older than the window", async () => {
    const repo = new FakeDeploymentsRepo();
    await repo.insert(
      aDeployment({ environment: "prod", sha: sha("old"), deployedAt: daysAgo(200) }),
    );

    const facts = await loadFacts(repo, "api", NOW);

    expect(facts.map((f) => f.sha)).toEqual([sha("old")]);
  });

  it("lists an event once when it is both recent and the latest success", async () => {
    const repo = new FakeDeploymentsRepo();
    await repo.insert(aDeployment({ deployedAt: daysAgo(1) }));

    const facts = await loadFacts(repo, "api", NOW);

    expect(facts).toHaveLength(1);
  });

  it("returns nothing for a service with no events", async () => {
    expect(await loadFacts(new FakeDeploymentsRepo(), "ghost", NOW)).toEqual([]);
  });
});

describe("loadEnvironments", () => {
  it("returns the configured environments even when nothing was deployed", async () => {
    const envs = await loadEnvironments(new FakeDeploymentsRepo(), aConfig());

    expect(envs).toEqual(["dev", "staging", "prod"]);
  });

  it("puts configured environments first, in order, then unknown ones alphabetically", async () => {
    const repo = new FakeDeploymentsRepo();
    for (const environment of ["qa", "prod", "perf", "dev"]) {
      await repo.insert(aDeployment({ environment }));
    }

    const envs = await loadEnvironments(repo, aConfig());

    expect(envs).toEqual(["dev", "staging", "prod", "perf", "qa"]);
  });

  it("follows ENV_ORDER when it is set", async () => {
    const envs = await loadEnvironments(
      new FakeDeploymentsRepo(),
      aConfig({ ENV_ORDER: "test,live" }),
    );

    expect(envs).toEqual(["test", "live"]);
  });
});
