import { OverviewResponseSchema, type OverviewResponse } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aCommit, aCompare, aConfig, aDeployment, sha } from "../../test/builders.js";
import { expectContract } from "../../test/contract.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { createLogger } from "../logger.js";
import { createCompareService } from "./compare.js";
import type { Deadline } from "./deadline.js";
import { OVERVIEW_BUDGET_MS, createOverviewService } from "./overview.js";
import { GitHubRateLimitError, GitHubUnavailableError, type NewDeployment } from "./ports.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const REPO = "acme/shop-api";

const DEV = sha("dev");
const STAGING = sha("staging");
const PROD = sha("prod");

function setup(options: { deadline?: (ms: number) => Deadline } = {}) {
  const repo = new FakeDeploymentsRepo();
  const github = new FakeGitHub();
  const cache = new InMemoryCompareCache();
  const lines: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  const compare = createCompareService({ gateway: github, cache, logger });
  const overview = createOverviewService({
    deploymentsRepo: repo,
    compare,
    clock: new FixedClock(NOW),
    config: aConfig(),
    logger,
    ...options,
  });
  return {
    repo,
    github,
    overview,
    deploy: (o: Partial<NewDeployment>) => repo.insert(aDeployment({ repo: REPO, ...o })),
    build: async () => {
      const view = await overview.build();
      return expectContract(OverviewResponseSchema, view);
    },
    errorLogs: () =>
      lines
        .map((l) => JSON.parse(l) as { level: number; msg: string })
        .filter((l) => l.level >= 50),
  };
}

const cellOf = (view: OverviewResponse, service: string, environment: string) =>
  view.services.find((s) => s.name === service)?.cells.find((c) => c.environment === environment);

const promotionOf = (view: OverviewResponse, service: string, from: string) =>
  view.services.find((s) => s.name === service)?.promotions.find((p) => p.from === from);

describe("overview: what exists", () => {
  it("is empty, with the configured environments, when nothing was ever deployed", async () => {
    const { build } = setup();

    const view = await build();

    expect(view.services).toEqual([]);
    expect(view.environments).toEqual(["dev", "staging", "prod"]);
    expect(view.generatedAt).toBe(NOW.toISOString());
  });

  it("lists services by name, each with the repo of its first event", async () => {
    const { deploy, build } = setup();
    await deploy({ service: "web", repo: "acme/web" });
    await deploy({ service: "api" });

    const view = await build();

    expect(view.services.map((s) => [s.name, s.repo])).toEqual([
      ["api", REPO],
      ["web", "acme/web"],
    ]);
  });

  it("puts configured environments first, in order, and unknown ones after, alphabetically", async () => {
    const { deploy, build } = setup();
    for (const environment of ["qa", "prod", "perf", "dev"]) await deploy({ environment });

    const view = await build();

    expect(view.environments).toEqual(["dev", "staging", "prod", "perf", "qa"]);
    expect(view.services[0]?.cells.map((c) => c.environment)).toEqual(view.environments);
  });
});

describe("overview: cells", () => {
  it("shows the live version with its details", async () => {
    const { deploy, build } = setup();
    await deploy({
      environment: "staging",
      sha: STAGING,
      version: "v1.4.2",
      deployedBy: "ankon",
      deployedAt: ago(0.5),
    });

    const view = await build();

    expect(cellOf(view, "api", "staging")?.live).toEqual({
      sha: STAGING,
      shortSha: STAGING.slice(0, 7),
      version: "v1.4.2",
      deployedAt: ago(0.5).toISOString(),
      deployedBy: "ankon",
      kind: "deploy",
    });
  });

  it("shows an environment that was never deployed as empty, with no age level", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "dev" });

    const view = await build();

    expect(cellOf(view, "api", "prod")).toEqual({
      environment: "prod",
      live: null,
      age: { days: 0, level: "none" },
      lastAttempt: null,
    });
  });

  it.each([
    { name: "fresh", days: 0.5, level: "ok", shown: 0.5 },
    { name: "at the warn boundary", days: 3, level: "warn", shown: 3 },
    { name: "past the stale boundary", days: 8, level: "stale", shown: 8 },
  ])("ages a non-final environment: $name is $level", async ({ days, level, shown }) => {
    const { deploy, build } = setup();
    await deploy({ environment: "dev", deployedAt: ago(days) });

    const view = await build();

    expect(cellOf(view, "api", "dev")?.age).toEqual({ days: shown, level });
  });

  it("never ages the final environment, however old its deploy", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "prod", deployedAt: ago(30) });

    const view = await build();

    expect(cellOf(view, "api", "prod")?.age).toEqual({ days: 30, level: "none" });
  });

  it("keeps the live version when a later deploy failed, and reports the failure", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "staging", sha: STAGING, deployedAt: ago(2) });
    await deploy({ environment: "staging", sha: DEV, status: "failed", deployedAt: ago(1) });

    const view = await build();
    const cell = cellOf(view, "api", "staging");

    expect(cell?.live?.sha).toBe(STAGING);
    expect(cell?.lastAttempt).toEqual({
      status: "failed",
      at: ago(1).toISOString(),
      sha: DEV,
    });
  });

  it("reports no failure once a later deploy succeeded", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "staging", sha: STAGING, status: "failed", deployedAt: ago(2) });
    await deploy({ environment: "staging", sha: DEV, deployedAt: ago(1) });

    const view = await build();

    expect(cellOf(view, "api", "staging")?.lastAttempt).toBeNull();
  });

  it("shows a failed first deploy as not live, with the failure", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "dev", status: "failed", deployedAt: ago(1) });

    const view = await build();
    const cell = cellOf(view, "api", "dev");

    expect(cell?.live).toBeNull();
    expect(cell?.lastAttempt?.status).toBe("failed");
  });

  it("labels a return to an earlier version a rollback", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "staging", sha: sha("a"), deployedAt: ago(3) });
    await deploy({ environment: "staging", sha: sha("b"), deployedAt: ago(2) });
    await deploy({ environment: "staging", sha: sha("a"), deployedAt: ago(1) });

    const view = await build();

    expect(cellOf(view, "api", "staging")?.live?.kind).toBe("rollback");
  });

  it("gives the same overview whatever order the events arrived in", async () => {
    const events = [
      { environment: "staging", sha: sha("a"), deployedAt: ago(3) },
      { environment: "staging", sha: sha("b"), deployedAt: ago(2) },
      { environment: "staging", sha: sha("a"), deployedAt: ago(1) },
      { environment: "dev", sha: sha("c"), status: "failed" as const, deployedAt: ago(1) },
    ];
    const inOrder = setup();
    for (const e of events) await inOrder.deploy(e);
    const reversed = setup();
    for (const e of [...events].reverse()) await reversed.deploy(e);

    const a = await inOrder.build();
    const b = await reversed.build();

    // ids differ with insertion order, so compare what a reader sees
    expect(b.services[0]?.cells).toEqual(a.services[0]?.cells);
  });

  it("shows an environment's last deploy even when it is older than the history window", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "prod", sha: PROD, deployedAt: ago(200) });

    const view = await build();

    expect(cellOf(view, "api", "prod")?.live?.sha).toBe(PROD);
  });

  it("labels a return to a version last deployed before the window a plain deploy (ADR-0006)", async () => {
    const { deploy, build } = setup();
    await deploy({ environment: "staging", sha: sha("a"), deployedAt: ago(200) });
    await deploy({ environment: "staging", sha: sha("b"), deployedAt: ago(10) });
    await deploy({ environment: "staging", sha: sha("a"), deployedAt: ago(1) });

    const view = await build();

    expect(cellOf(view, "api", "staging")?.live?.kind).toBe("deploy");
  });
});

describe("overview: what is waiting between environments", () => {
  async function threeEnvironments(setupResult = setup()) {
    const { deploy } = setupResult;
    await deploy({ environment: "dev", sha: DEV, deployedAt: ago(0.1) });
    await deploy({ environment: "staging", sha: STAGING, deployedAt: ago(0.2) });
    await deploy({ environment: "prod", sha: PROD, deployedAt: ago(0.3) });
    return setupResult;
  }

  it("compares the target environment's sha with the source's, for each neighbouring pair", async () => {
    const world = await threeEnvironments();
    world.github.whenCompare(REPO, STAGING, DEV, aCompare({ aheadBy: 3 }));
    world.github.whenCompare(REPO, PROD, STAGING, aCompare({ aheadBy: 1 }));

    const view = await world.build();

    expect(view.services[0]?.promotions.map((p) => [p.from, p.to])).toEqual([
      ["dev", "staging"],
      ["staging", "prod"],
    ]);
    expect(world.github.calls.compare.map((c) => [c.base, c.head])).toEqual([
      [STAGING, DEV],
      [PROD, STAGING],
    ]);
  });

  it.each([
    {
      name: "ahead by 3",
      result: aCompare({ status: "ahead", aheadBy: 3 }),
      diff: { state: "ahead", aheadBy: 3, level: "ok", truncated: false },
    },
    {
      name: "ahead by 10 (warn)",
      result: aCompare({ status: "ahead", aheadBy: 10 }),
      diff: { state: "ahead", aheadBy: 10, level: "warn", truncated: false },
    },
    {
      name: "ahead by 25 (stale)",
      result: aCompare({ status: "ahead", aheadBy: 25 }),
      diff: { state: "ahead", aheadBy: 25, level: "stale", truncated: false },
    },
    {
      name: "identical",
      result: aCompare({ status: "identical", aheadBy: 0, commits: [] }),
      diff: { state: "in_sync", level: "ok" },
    },
    {
      name: "behind (the target has something the source lacks)",
      result: aCompare({ status: "behind", aheadBy: 0, behindBy: 2, commits: [] }),
      diff: { state: "target_ahead", targetAheadBy: 2, level: "warn" },
    },
    {
      name: "diverged",
      result: aCompare({ status: "diverged", aheadBy: 2, behindBy: 1 }),
      diff: { state: "diverged", aheadBy: 2, targetAheadBy: 1, level: "warn" },
    },
  ])("reports $name", async ({ result, diff }) => {
    const world = await threeEnvironments();
    world.github.whenCompare(REPO, STAGING, DEV, result);
    world.github.whenCompare(
      REPO,
      PROD,
      STAGING,
      aCompare({ status: "identical", aheadBy: 0, commits: [] }),
    );

    const view = await world.build();

    expect(promotionOf(view, "api", "dev")?.diff).toEqual(diff);
  });

  it("says truncated when GitHub listed fewer commits than the range holds", async () => {
    const world = await threeEnvironments();
    const commits = Array.from({ length: 250 }, () => aCommit());
    world.github.whenCompare(
      REPO,
      STAGING,
      DEV,
      aCompare({ aheadBy: 300, totalCommits: 300, commits }),
    );
    world.github.whenCompare(
      REPO,
      PROD,
      STAGING,
      aCompare({ status: "identical", aheadBy: 0, commits: [] }),
    );

    const view = await world.build();

    expect(promotionOf(view, "api", "dev")?.diff).toMatchObject({ aheadBy: 300, truncated: true });
  });

  it("is in sync without asking GitHub when both environments run the same sha", async () => {
    const { deploy, github, build } = setup();
    await deploy({ environment: "dev", sha: DEV });
    await deploy({ environment: "staging", sha: DEV });

    const view = await build();

    expect(promotionOf(view, "api", "dev")?.diff).toEqual({ state: "in_sync", level: "ok" });
    expect(github.calls.compare).toHaveLength(0);
  });

  it("is unknown, without asking GitHub, when one side was never deployed", async () => {
    const { deploy, github, build } = setup();
    await deploy({ environment: "dev", sha: DEV });

    const view = await build();

    expect(promotionOf(view, "api", "dev")?.diff).toEqual({ state: "unknown", level: "none" });
    expect(promotionOf(view, "api", "staging")?.diff).toEqual({ state: "unknown", level: "none" });
    expect(github.calls.compare).toHaveLength(0);
  });

  it("does not ask GitHub again for a pair it already knows, on the next overview", async () => {
    const world = await threeEnvironments();
    world.github.whenCompare(REPO, STAGING, DEV, aCompare());
    world.github.whenCompare(REPO, PROD, STAGING, aCompare());

    await world.build();
    await world.build();

    expect(world.github.calls.compare).toHaveLength(2);
  });

  it("stays out of the overview when one service has no events", async () => {
    const world = await threeEnvironments();
    world.github.whenCompare(REPO, STAGING, DEV, aCompare());
    world.github.whenCompare(REPO, PROD, STAGING, aCompare());

    const view = await world.build();

    expect(view.services).toHaveLength(1);
  });
});

describe("overview: when GitHub or the cache fails", () => {
  async function twoEnvironments() {
    const world = setup();
    await world.deploy({ environment: "dev", sha: DEV });
    await world.deploy({ environment: "staging", sha: STAGING });
    return world;
  }

  it.each([
    { name: "rate limited", error: new GitHubRateLimitError() },
    { name: "unavailable", error: new GitHubUnavailableError() },
  ])(
    "shows the pair as unavailable when GitHub is $name, and does not log an error",
    async ({ error }) => {
      const world = await twoEnvironments();
      world.github.whenCompare(REPO, STAGING, DEV, error);

      const view = await world.build();

      expect(promotionOf(view, "api", "dev")?.diff).toEqual({
        state: "unavailable",
        level: "none",
      });
      expect(world.errorLogs()).toHaveLength(0);
    },
  );

  it("still shows every cell when GitHub is down", async () => {
    const world = await twoEnvironments();
    world.github.failEverything(new GitHubUnavailableError());

    const view = await world.build();

    expect(cellOf(view, "api", "dev")?.live?.sha).toBe(DEV);
    expect(cellOf(view, "api", "staging")?.live?.sha).toBe(STAGING);
  });

  it("does not remember a failure: the next overview asks again and can succeed", async () => {
    const world = await twoEnvironments();
    world.github.whenCompare(REPO, STAGING, DEV, new GitHubUnavailableError());
    await world.build();
    world.github.whenCompare(REPO, STAGING, DEV, aCompare({ aheadBy: 2 }));

    const view = await world.build();

    expect(promotionOf(view, "api", "dev")?.diff).toMatchObject({ state: "ahead", aheadBy: 2 });
  });

  it("shows the pair as unavailable, and logs at error level, for an error nobody expected", async () => {
    const world = await twoEnvironments();
    world.github.whenCompare(REPO, STAGING, DEV, new Error("something nobody planned for"));

    const view = await world.build();

    expect(promotionOf(view, "api", "dev")?.diff).toEqual({ state: "unavailable", level: "none" });
    const [entry, ...rest] = world.errorLogs();
    expect(rest).toHaveLength(0);
    expect(JSON.stringify(entry)).toContain("something nobody planned for");
  });
});

describe("overview: the time budget", () => {
  it("allows 8 seconds in all", () => {
    expect(OVERVIEW_BUDGET_MS).toBe(8000);
  });

  it("shows pairs that have not finished as unavailable and keeps the ones that have", async () => {
    let expire = () => {};
    let cancelled = false;
    const deadline = (ms: number): Deadline => {
      expect(ms).toBe(OVERVIEW_BUDGET_MS);
      return {
        expired: new Promise<void>((resolve) => (expire = resolve)),
        cancel: () => (cancelled = true),
      };
    };
    const world = setup({ deadline });
    await world.deploy({ environment: "dev", sha: DEV });
    await world.deploy({ environment: "staging", sha: STAGING });
    await world.deploy({ environment: "prod", sha: PROD });
    world.github.whenCompare(REPO, STAGING, DEV, aCompare({ aheadBy: 4 }));
    world.github.whenCompare(REPO, PROD, STAGING, new Promise(() => {})); // a GitHub that never answers

    const pending = world.build();
    await new Promise((resolve) => setImmediate(resolve));
    expire();
    const view = await pending;

    expect(promotionOf(view, "api", "dev")?.diff).toMatchObject({ state: "ahead", aheadBy: 4 });
    expect(promotionOf(view, "api", "staging")?.diff).toEqual({
      state: "unavailable",
      level: "none",
    });
    expect(cancelled).toBe(true);
  });

  it("does not wait for the budget when everything finishes sooner", async () => {
    let cancelled = false;
    const world = setup({
      deadline: () => ({ expired: new Promise<void>(() => {}), cancel: () => (cancelled = true) }),
    });
    await world.deploy({ environment: "dev", sha: DEV });
    await world.deploy({ environment: "staging", sha: STAGING });
    world.github.whenCompare(REPO, STAGING, DEV, aCompare());

    const view = await world.build();

    expect(promotionOf(view, "api", "dev")?.diff.state).toBe("ahead");
    expect(cancelled).toBe(true);
  });
});
