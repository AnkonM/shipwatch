import { OverviewResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aCommit, aConfig, sha } from "../../test/builders.js";
import { expectContract } from "../../test/contract.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { createCompareService } from "../services/compare.js";
import { createIngestService } from "../services/ingest.js";
import { createLogger } from "../logger.js";
import { createOverviewService } from "../services/overview.js";
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
} from "../services/ports.js";
import { aDeployment } from "../../test/builders.js";
import { SeedError } from "./plan.js";
import { runSeed } from "./run.js";

const ANCHOR = new Date("2026-12-18T12:00:00.000Z");
const REPO = "acme/shop-api";
const COMMITS = Array.from({ length: 40 }, (_, i) => aCommit({ sha: sha(`seed${i}`) }));

function setup() {
  const repo = new FakeDeploymentsRepo();
  const github = new FakeGitHub().whenListCommits(REPO, COMMITS);
  const clock = new FixedClock(ANCHOR);
  const ingest = createIngestService({ deploymentsRepo: repo, clock });
  const seed = () => runSeed({ repo: REPO, gateway: github, ingest, anchor: ANCHOR });
  return { repo, github, clock, seed };
}

describe("runSeed", () => {
  it("asks GitHub for the newest 40 commits, once, and stores the planned events", async () => {
    const { repo, github, seed } = setup();

    const summary = await seed();

    expect(github.calls.listCommits).toEqual([{ repo: REPO, limit: 40 }]);
    expect(summary).toMatchObject({
      repo: REPO,
      services: 3,
      created: repo.rows.length,
      duplicates: 0,
    });
    expect(summary.events).toBe(repo.rows.length);
    expect(repo.rows.length).toBeGreaterThanOrEqual(25);
  });

  it("changes nothing when it runs a second time: same rows, all reported as already there", async () => {
    const { repo, seed } = setup();
    const first = await seed();
    const afterFirst = JSON.stringify(repo.rows);

    const second = await seed();

    expect(second).toMatchObject({ created: 0, duplicates: first.events });
    expect(JSON.stringify(repo.rows)).toBe(afterFirst);
  });

  it("produces a grid with an ahead pair, a rollback, a failed deploy and a stale service", async () => {
    const { repo, github, clock, seed } = setup();
    await seed();
    github.failEverything(new GitHubUnavailableError()); // the cells do not need GitHub
    const logger = createLogger("silent");
    const overview = createOverviewService({
      deploymentsRepo: repo,
      compare: createCompareService({ gateway: github, cache: new InMemoryCompareCache(), logger }),
      clock,
      config: aConfig(),
      logger,
    });

    const view = expectContract(OverviewResponseSchema, await overview.build());
    const cell = (service: string, env: string) =>
      view.services.find((s) => s.name === service)?.cells.find((c) => c.environment === env);

    expect(view.services.map((s) => s.name)).toEqual(["api", "web", "worker"]);
    expect(cell("api", "dev")?.live?.sha).toBe(COMMITS[0]?.sha);
    expect(cell("web", "staging")?.live?.kind).toBe("rollback");
    expect(cell("web", "dev")?.lastAttempt?.status).toBe("failed");
    expect(cell("worker", "dev")?.age.level).toBe("stale");
    expect(cell("api", "dev")?.age.level).toBe("ok");
  });

  it("explains a repository GitHub cannot find", async () => {
    const { github, seed } = setup();
    github.whenListCommits(REPO, new GitHubNotFoundError());

    await expect(seed()).rejects.toThrow(/does not have acme\/shop-api.*private/i);
    await expect(seed()).rejects.toBeInstanceOf(SeedError);
  });

  it.each([
    { name: "rate limited", error: new GitHubRateLimitError() },
    { name: "unavailable", error: new GitHubUnavailableError() },
  ])("explains GitHub being $name and points to GITHUB_TOKEN", async ({ error }) => {
    const { github, seed } = setup();
    github.whenListCommits(REPO, error);

    await expect(seed()).rejects.toThrow(/GITHUB_TOKEN/);
  });

  it("stops with a clear message when the repository has too little history", async () => {
    const { github, seed } = setup();
    github.whenListCommits(REPO, COMMITS.slice(0, 10));

    await expect(seed()).rejects.toThrow(/at least 30 commits/);
  });

  it("names the service and its repo when the database already has that service under another repo", async () => {
    const { repo, seed } = setup();
    await repo.insert(aDeployment({ service: "api", repo: "someone/else" }));

    const attempt = seed();

    await expect(attempt).rejects.toBeInstanceOf(SeedError);
    await expect(attempt).rejects.toThrow(/api.*someone\/else/);
    await expect(attempt).rejects.toThrow(/empty database|different --repo/i);
  });

  it("does not hide a failure that is not GitHub's", async () => {
    const { github, seed } = setup();
    github.whenListCommits(REPO, new Error("something else broke"));

    await expect(seed()).rejects.toThrow("something else broke");
  });
});
