import { LookupResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aCompare, aConfig, aDeployment, sha } from "../../test/builders.js";
import { expectContract } from "../../test/contract.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { NotFoundError, UpstreamError } from "../errors.js";
import { createLogger } from "../logger.js";
import { createCompareService } from "./compare.js";
import type { Deadline } from "./deadline.js";
import { createLookupService } from "./lookup.js";
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
  type NewDeployment,
  type PullRequestInfo,
} from "./ports.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const REPO = "acme/shop-api";
const TARGET = sha("target");
const DEV = sha("dev");
const STAGING = sha("staging");

const merged = (overrides: Partial<PullRequestInfo> = {}): PullRequestInfo => ({
  number: 123,
  title: "Fix retry loop",
  state: "closed",
  merged: true,
  mergeCommitSha: TARGET,
  headSha: sha("head"),
  ...overrides,
});

function setup(options: { deadline?: (ms: number) => Deadline } = {}) {
  const repo = new FakeDeploymentsRepo();
  const github = new FakeGitHub();
  const lines: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  const compare = createCompareService({
    gateway: github,
    cache: new InMemoryCompareCache(),
    logger,
  });
  const lookup = createLookupService({
    deploymentsRepo: repo,
    gateway: github,
    compare,
    clock: new FixedClock(NOW),
    config: aConfig(),
    logger,
    ...options,
  });
  return {
    repo,
    github,
    deploy: (o: Partial<NewDeployment>) => repo.insert(aDeployment({ repo: REPO, ...o })),
    byPr: async (pr = 123) =>
      expectContract(LookupResponseSchema, await lookup.lookup({ service: "api", pr })),
    bySha: async (sha: string) =>
      expectContract(LookupResponseSchema, await lookup.lookup({ service: "api", sha })),
    lookup,
    errorLogs: () =>
      lines.map((l) => JSON.parse(l) as { level: number }).filter((l) => l.level >= 50),
  };
}

async function devAndStaging() {
  const world = setup();
  await world.deploy({ environment: "dev", sha: DEV, deployedAt: ago(1) });
  await world.deploy({ environment: "staging", sha: STAGING, deployedAt: ago(2) });
  world.github.whenPullRequest(REPO, 123, merged());
  return world;
}

describe("lookup by pull request: a merged one", () => {
  it("says where the change is, and that production has nothing yet", async () => {
    const world = await devAndStaging();
    world.github.whenCompare(REPO, TARGET, DEV, aCompare({ status: "ahead" }));
    world.github.whenCompare(REPO, TARGET, STAGING, aCompare({ status: "ahead" }));

    const result = await world.byPr();

    expect(result).toEqual({
      service: "api",
      target: { sha: TARGET, shortSha: TARGET.slice(0, 7), prNumber: 123, title: "Fix retry loop" },
      state: "ok",
      environments: [
        { environment: "dev", deployedSha: DEV, contained: true },
        { environment: "staging", deployedSha: STAGING, contained: true },
        { environment: "prod", deployedSha: null, contained: null, reason: "no_deploy" },
      ],
    });
  });

  it("asks GitHub whether the sha the environment runs is ahead of the merge commit", async () => {
    const world = await devAndStaging();
    world.github.whenCompare(REPO, TARGET, DEV, aCompare({ status: "ahead" }));
    world.github.whenCompare(
      REPO,
      TARGET,
      STAGING,
      aCompare({ status: "identical", aheadBy: 0, commits: [] }),
    );

    await world.byPr();

    expect(world.github.calls.compare.map((c) => [c.base, c.head])).toEqual([
      [TARGET, DEV],
      [TARGET, STAGING],
    ]);
  });

  it.each([
    { status: "ahead", contained: true },
    { status: "identical", contained: true },
    { status: "behind", contained: false },
    { status: "diverged", contained: false },
  ] as const)(
    "is contained: $contained when the environment is $status of the change",
    async ({ status, contained }) => {
      const world = await devAndStaging();
      world.github.whenCompare(REPO, TARGET, DEV, aCompare({ status }));
      world.github.whenCompare(REPO, TARGET, STAGING, aCompare({ status }));

      const result = await world.byPr();

      expect(result.environments[0]?.contained).toBe(contained);
    },
  );

  it("is contained without asking GitHub when the environment runs the very commit", async () => {
    const world = setup();
    await world.deploy({ environment: "dev", sha: TARGET });
    world.github.whenPullRequest(REPO, 123, merged());

    const result = await world.byPr();

    expect(result.environments[0]).toEqual({
      environment: "dev",
      deployedSha: TARGET,
      contained: true,
    });
    expect(world.github.calls.compare).toHaveLength(0);
  });

  it("treats an environment with only failed deploys as not deployed", async () => {
    const world = setup();
    await world.deploy({ environment: "dev", sha: DEV, status: "failed" });
    world.github.whenPullRequest(REPO, 123, merged());

    const result = await world.byPr();

    expect(result.environments[0]).toEqual({
      environment: "dev",
      deployedSha: null,
      contained: null,
      reason: "no_deploy",
    });
  });

  it("lists the configured environments in order, then others alphabetically", async () => {
    const world = setup();
    for (const environment of ["qa", "prod", "dev"]) {
      await world.deploy({ environment, sha: TARGET });
    }
    world.github.whenPullRequest(REPO, 123, merged());

    const result = await world.byPr();

    expect(result.environments.map((e) => e.environment)).toEqual(["dev", "staging", "prod", "qa"]);
  });
});

describe("lookup by pull request: other outcomes", () => {
  it.each([
    { name: "open", pr: merged({ state: "open", merged: false, mergeCommitSha: null }) },
    {
      name: "closed without merging",
      pr: merged({ state: "closed", merged: false, mergeCommitSha: null }),
    },
  ])(
    "answers not_merged, with no environments and no compare, for a PR that is $name",
    async ({ pr }) => {
      const world = await devAndStaging();
      world.github.whenPullRequest(REPO, 123, pr);

      const result = await world.byPr();

      expect(result).toEqual({
        service: "api",
        target: {
          sha: pr.headSha,
          shortSha: pr.headSha.slice(0, 7),
          prNumber: 123,
          title: "Fix retry loop",
        },
        state: "not_merged",
        environments: [],
      });
      expect(world.github.calls.compare).toHaveLength(0);
    },
  );

  it("is not found for a PR GitHub does not have", async () => {
    const world = await devAndStaging();
    world.github.whenPullRequest(REPO, 999, new GitHubNotFoundError());

    await expect(world.lookup.lookup({ service: "api", pr: 999 })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it.each([
    { name: "rate limited", error: new GitHubRateLimitError() },
    { name: "unavailable", error: new GitHubUnavailableError() },
  ])("is an upstream error, not a 500, when GitHub is $name", async ({ error }) => {
    const world = await devAndStaging();
    world.github.whenPullRequest(REPO, 123, error);

    await expect(world.lookup.lookup({ service: "api", pr: 123 })).rejects.toBeInstanceOf(
      UpstreamError,
    );
  });

  it("is an upstream error when GitHub says merged but gives no merge commit", async () => {
    const world = await devAndStaging();
    world.github.whenPullRequest(REPO, 123, merged({ mergeCommitSha: null }));

    await expect(world.lookup.lookup({ service: "api", pr: 123 })).rejects.toBeInstanceOf(
      UpstreamError,
    );
  });

  it("is not found for a service nobody reported, without calling GitHub", async () => {
    const { lookup, github } = setup();

    await expect(lookup.lookup({ service: "ghost", pr: 1 })).rejects.toBeInstanceOf(NotFoundError);
    expect(github.calls.getPullRequest).toHaveLength(0);
  });
});

describe("lookup by commit", () => {
  it("resolves a short sha through GitHub, in lower case", async () => {
    const world = await devAndStaging();
    world.github.whenResolve(REPO, "abcdef1", TARGET);
    world.github.whenCompare(REPO, TARGET, DEV, aCompare({ status: "ahead" }));
    world.github.whenCompare(REPO, TARGET, STAGING, aCompare({ status: "behind" }));

    const result = await world.bySha("ABCDEF1");

    expect(world.github.calls.resolveSha).toEqual([{ repo: REPO, ref: "abcdef1" }]);
    expect(result.target).toEqual({ sha: TARGET, shortSha: TARGET.slice(0, 7) });
    expect(result.state).toBe("ok");
    expect(result.environments.map((e) => e.contained)).toEqual([true, false, null]);
  });

  it("does not ask GitHub to resolve a full sha, and lower-cases it", async () => {
    const world = await devAndStaging();
    world.github.whenCompare(REPO, TARGET, DEV, aCompare());
    world.github.whenCompare(REPO, TARGET, STAGING, aCompare());

    const result = await world.bySha(TARGET.toUpperCase());

    expect(world.github.calls.resolveSha).toHaveLength(0);
    expect(result.target.sha).toBe(TARGET);
  });

  it("cannot tell a full sha that does not exist from one that is just unreachable: every environment is unavailable", async () => {
    const world = await devAndStaging();
    world.github.whenCompare(REPO, TARGET, DEV, new GitHubNotFoundError());
    world.github.whenCompare(REPO, TARGET, STAGING, new GitHubNotFoundError());

    const result = await world.bySha(TARGET);

    expect(world.github.calls.resolveSha).toHaveLength(0);
    expect(result.state).toBe("ok");
    expect(result.environments.slice(0, 2).map((e) => [e.contained, e.reason])).toEqual([
      [null, "unavailable"],
      [null, "unavailable"],
    ]);
  });

  it("is not found for a commit GitHub does not have", async () => {
    const world = await devAndStaging();
    world.github.whenResolve(REPO, "abcdef1", new GitHubNotFoundError());

    await expect(world.lookup.lookup({ service: "api", sha: "abcdef1" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("is an upstream error when GitHub cannot resolve the sha", async () => {
    const world = await devAndStaging();
    world.github.whenResolve(REPO, "abcdef1", new GitHubUnavailableError());

    await expect(world.lookup.lookup({ service: "api", sha: "abcdef1" })).rejects.toBeInstanceOf(
      UpstreamError,
    );
  });
});

describe("lookup: when one environment cannot be compared", () => {
  it("answers unavailable for that environment only, and keeps the rest", async () => {
    const world = await devAndStaging();
    world.github.whenCompare(REPO, TARGET, DEV, new GitHubUnavailableError());
    world.github.whenCompare(REPO, TARGET, STAGING, aCompare({ status: "ahead" }));

    const result = await world.byPr();

    expect(result.environments.slice(0, 2)).toEqual([
      { environment: "dev", deployedSha: DEV, contained: null, reason: "unavailable" },
      { environment: "staging", deployedSha: STAGING, contained: true },
    ]);
    expect(world.errorLogs()).toHaveLength(0);
  });

  it("does the same for an error nobody expected, and logs it at error level", async () => {
    const world = await devAndStaging();
    world.github.whenCompare(REPO, TARGET, DEV, new Error("nobody planned for this"));
    world.github.whenCompare(REPO, TARGET, STAGING, aCompare());

    const result = await world.byPr();

    expect(result.environments[0]).toMatchObject({ contained: null, reason: "unavailable" });
    expect(world.errorLogs()).toHaveLength(1);
  });

  it("answers unavailable for environments still waiting when the time budget ends", async () => {
    let expire = () => {};
    const deadline = (): Deadline => ({
      expired: new Promise<void>((resolve) => (expire = resolve)),
      cancel: () => {},
    });
    const world = setup({ deadline });
    await world.deploy({ environment: "dev", sha: DEV });
    await world.deploy({ environment: "staging", sha: STAGING });
    world.github.whenPullRequest(REPO, 123, merged());
    world.github.whenCompare(REPO, TARGET, DEV, aCompare({ status: "ahead" }));
    world.github.whenCompare(REPO, TARGET, STAGING, new Promise(() => {}));

    const pending = world.byPr();
    await new Promise((resolve) => setImmediate(resolve));
    expire();
    const result = await pending;

    expect(result.environments.map((e) => e.contained)).toEqual([true, null, null]);
    expect(result.environments[1]).toMatchObject({ reason: "unavailable" });
  });
});
