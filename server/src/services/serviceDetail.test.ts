import { ServiceDetailResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aCommit, aCompare, aConfig, aDeployment, sha } from "../../test/builders.js";
import { expectContract } from "../../test/contract.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { NotFoundError } from "../errors.js";
import { createLogger } from "../logger.js";
import { createCompareService } from "./compare.js";
import type { Deadline } from "./deadline.js";
import { createOverviewService } from "./overview.js";
import { GitHubUnavailableError, type NewDeployment } from "./ports.js";
import { createServiceDetailService } from "./serviceDetail.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const REPO = "acme/shop-api";
const DEV = sha("dev");
const STAGING = sha("staging");
const PROD = sha("prod");

function setup(options: { deadline?: (ms: number) => Deadline } = {}) {
  const repo = new FakeDeploymentsRepo();
  const github = new FakeGitHub();
  const logger = createLogger("silent");
  const compare = createCompareService({
    gateway: github,
    cache: new InMemoryCompareCache(),
    logger,
  });
  const shared = {
    deploymentsRepo: repo,
    compare,
    clock: new FixedClock(NOW),
    config: aConfig(),
    logger,
    ...options,
  };
  return {
    repo,
    github,
    detail: createServiceDetailService(shared),
    overview: createOverviewService(shared),
    deploy: (o: Partial<NewDeployment>) => repo.insert(aDeployment({ repo: REPO, ...o })),
  };
}

/** `count` commits, oldest first, each with its own sha and a PR number in the title. */
function commits(count: number) {
  return Array.from({ length: count }, (_, i) =>
    aCommit({ sha: sha(`c${i}`), message: `change ${i} (#${i + 1})\n\nlonger body` }),
  );
}

describe("service detail", () => {
  it("is not found for a service that has no events", async () => {
    const { detail } = setup();

    await expect(detail.get("ghost")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("shows the same cells and promotions as the overview for that service", async () => {
    const { deploy, github, detail, overview } = setup();
    await deploy({ environment: "dev", sha: DEV, deployedAt: ago(1) });
    await deploy({ environment: "staging", sha: STAGING, deployedAt: ago(2) });
    github.whenCompare(REPO, STAGING, DEV, aCompare({ aheadBy: 3 }));

    const page = await detail.get("api");
    const grid = (await overview.build()).services[0];

    expect(page.name).toBe(grid?.name);
    expect(page.repo).toBe(grid?.repo);
    expect(page.cells).toEqual(grid?.cells);
    expect(page.promotions.map(({ from, to, diff }) => ({ from, to, diff }))).toEqual(
      grid?.promotions,
    );
  });

  it("lists the pending commits oldest first, with short sha, title and PR numbers", async () => {
    const { deploy, github, detail } = setup();
    await deploy({ environment: "dev", sha: DEV });
    await deploy({ environment: "staging", sha: STAGING });
    github.whenCompare(
      REPO,
      STAGING,
      DEV,
      aCompare({ aheadBy: 2, totalCommits: 2, commits: commits(2) }),
    );

    const page = expectContract(ServiceDetailResponseSchema, await detail.get("api"));

    expect(page.promotions[0]?.commits).toEqual([
      {
        sha: sha("c0"),
        shortSha: sha("c0").slice(0, 7),
        title: "change 0 (#1)",
        author: "ankon",
        date: "2026-12-18T08:00:00Z",
        url: `https://github.com/acme/shop-api/commit/${sha("c0")}`,
        prNumbers: [1],
      },
      expect.objectContaining({ title: "change 1 (#2)", prNumbers: [2] }),
    ]);
  });

  it("shows only the oldest 50 when more are pending, and still counts them all", async () => {
    const { deploy, github, detail } = setup();
    await deploy({ environment: "dev", sha: DEV });
    await deploy({ environment: "staging", sha: STAGING });
    github.whenCompare(
      REPO,
      STAGING,
      DEV,
      aCompare({ aheadBy: 120, totalCommits: 120, commits: commits(120) }),
    );

    const promotion = (await detail.get("api")).promotions[0];

    expect(promotion?.commits).toHaveLength(50);
    expect(promotion?.commits[0]?.sha).toBe(sha("c0"));
    expect(promotion?.commits[49]?.sha).toBe(sha("c49"));
    expect(promotion?.diff).toMatchObject({ state: "ahead", aheadBy: 120, truncated: false });
  });

  it("flags a truncated compare and still shows the oldest 50", async () => {
    const { deploy, github, detail } = setup();
    await deploy({ environment: "dev", sha: DEV });
    await deploy({ environment: "staging", sha: STAGING });
    github.whenCompare(
      REPO,
      STAGING,
      DEV,
      aCompare({ aheadBy: 300, totalCommits: 300, commits: commits(250) }),
    );

    const promotion = (await detail.get("api")).promotions[0];

    expect(promotion?.diff).toMatchObject({ aheadBy: 300, truncated: true });
    expect(promotion?.commits).toHaveLength(50);
  });

  it.each([
    { name: "in sync", result: aCompare({ status: "identical", aheadBy: 0, commits: [] }) },
    {
      name: "behind",
      result: aCompare({ status: "behind", aheadBy: 0, behindBy: 2, commits: commits(2) }),
    },
    {
      name: "diverged",
      result: aCompare({ status: "diverged", aheadBy: 2, behindBy: 1, commits: commits(2) }),
    },
    { name: "unavailable", result: new GitHubUnavailableError() },
  ])("gives an empty commit list, always present, when the pair is $name", async ({ result }) => {
    const { deploy, github, detail } = setup();
    await deploy({ environment: "dev", sha: DEV });
    await deploy({ environment: "staging", sha: STAGING });
    github.whenCompare(REPO, STAGING, DEV, result);

    const page = expectContract(ServiceDetailResponseSchema, await detail.get("api"));

    expect(page.promotions[0]?.commits).toEqual([]);
  });

  it("gives an empty commit list for a pair with an undeployed side", async () => {
    const { deploy, detail } = setup();
    await deploy({ environment: "dev", sha: DEV });

    const page = await detail.get("api");

    expect(page.promotions.map((p) => p.commits)).toEqual([[], []]);
  });

  it("returns the pairs that finished and marks the rest unavailable when the time budget ends", async () => {
    let expire = () => {};
    const deadline = (): Deadline => ({
      expired: new Promise<void>((resolve) => (expire = resolve)),
      cancel: () => {},
    });
    const { deploy, github, detail } = setup({ deadline });
    await deploy({ environment: "dev", sha: DEV });
    await deploy({ environment: "staging", sha: STAGING });
    await deploy({ environment: "prod", sha: PROD });
    github.whenCompare(REPO, STAGING, DEV, aCompare({ aheadBy: 1 }));
    github.whenCompare(REPO, PROD, STAGING, new Promise(() => {}));

    const pending = detail.get("api");
    await new Promise((resolve) => setImmediate(resolve));
    expire();
    const page = await pending;

    expect(page.promotions.map((p) => p.diff.state)).toEqual(["ahead", "unavailable"]);
  });
});

describe("service timeline", () => {
  async function history() {
    const world = setup();
    await world.deploy({
      environment: "staging",
      sha: sha("a"),
      version: "v1",
      deployedAt: ago(5),
    });
    await world.deploy({ environment: "staging", sha: sha("b"), deployedAt: ago(4) });
    await world.deploy({ environment: "staging", sha: sha("b"), deployedAt: ago(3) });
    await world.deploy({
      environment: "staging",
      sha: sha("a"),
      deployedAt: ago(2),
      deployedBy: "ankon",
    });
    await world.deploy({
      environment: "prod",
      sha: sha("a"),
      status: "failed",
      deployedAt: ago(1),
    });
    return world;
  }

  it("is not found for a service that has no events", async () => {
    const { detail } = setup();

    await expect(detail.timeline("ghost", { limit: 50, before: null })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("lists newest first, with each entry's kind", async () => {
    const { detail } = await history();

    const page = await detail.timeline("api", { limit: 50, before: null });

    expect(page.entries.map((e) => [e.environment, e.kind])).toEqual([
      ["prod", "failed"],
      ["staging", "rollback"],
      ["staging", "redeploy"],
      ["staging", "deploy"],
      ["staging", "deploy"],
    ]);
    expect(page.next).toBeNull();
  });

  it("describes an entry in the documented wire shape", async () => {
    const { detail } = await history();

    const page = await detail.timeline("api", { limit: 50, before: null });

    const { id, ...rest } = page.entries[1]!;
    expect(id).toMatch(/^\d+$/);
    expect(rest).toEqual({
      environment: "staging",
      sha: sha("a"),
      shortSha: sha("a").slice(0, 7),
      status: "success",
      kind: "rollback",
      deployedAt: ago(2).toISOString(),
      deployedBy: "ankon",
    });
    expect(page.entries[4]).toMatchObject({ version: "v1" });
    expect(page.entries[3]).not.toHaveProperty("version");
  });

  it("narrows to one environment without changing the kinds", async () => {
    const { detail } = await history();

    const page = await detail.timeline("api", { environment: "staging", limit: 50, before: null });

    expect(page.entries.map((e) => e.kind)).toEqual(["rollback", "redeploy", "deploy", "deploy"]);
  });

  it("is empty for an environment the service never used", async () => {
    const { detail } = await history();

    const page = await detail.timeline("api", { environment: "dev", limit: 50, before: null });

    expect(page).toEqual({ entries: [], next: null });
  });

  it("pages with a cursor and visits every entry once", async () => {
    const { detail } = await history();
    const seen: string[] = [];
    let before = null as Awaited<ReturnType<typeof detail.timeline>>["next"];
    for (let guard = 0; guard < 10; guard++) {
      const page = await detail.timeline("api", { limit: 2, before });
      seen.push(...page.entries.map((e) => e.id));
      if (page.next === null) break;
      before = page.next;
    }

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
  });
});
