import { ChangesResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aCommit, aCompare, aConfig, aDeployment, sha } from "../../test/builders.js";
import { expectContract } from "../../test/contract.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeDeploymentsRepo } from "../../test/fakes/deploymentsRepo.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { ValidationError } from "../errors.js";
import { createLogger } from "../logger.js";
import { createChangesService } from "./changes.js";
import { createCompareService } from "./compare.js";
import type { Deadline } from "./deadline.js";
import { GitHubUnavailableError, type NewDeployment } from "./ports.js";

const NOW = new Date("2026-12-18T12:00:00.000Z");
const AT = NOW;
const minutesBefore = (minutes: number, from = AT) => new Date(from.getTime() - minutes * 60_000);
const daysBefore = (days: number, from = AT) => new Date(from.getTime() - days * 86_400_000);
const REPO = "acme/shop-api";

function setup(
  options: { deadline?: (ms: number) => Deadline; config?: Record<string, string> } = {},
) {
  const repo = new FakeDeploymentsRepo();
  const github = new FakeGitHub();
  const lines: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  const compare = createCompareService({
    gateway: github,
    cache: new InMemoryCompareCache(),
    logger,
  });
  const changes = createChangesService({
    deploymentsRepo: repo,
    compare,
    clock: new FixedClock(NOW),
    config: aConfig(options.config),
    logger,
    ...(options.deadline && { deadline: options.deadline }),
  });
  return {
    repo,
    github,
    deploy: (o: Partial<NewDeployment>) =>
      repo.insert(aDeployment({ repo: REPO, environment: "prod", ...o })),
    ask: async (
      query: Partial<{
        at: Date;
        windowMinutes: number;
        environment: string;
        service: string;
      }> = {},
    ) =>
      expectContract(
        ChangesResponseSchema,
        await changes.changes({ at: AT, windowMinutes: 120, ...query }),
      ),
    changes,
    errorLogs: () =>
      lines.map((l) => JSON.parse(l) as { level: number }).filter((l) => l.level >= 50),
  };
}

describe("changes: what is returned", () => {
  it("is empty, and says which environment and window it looked at, when nothing deployed", async () => {
    const { ask } = setup();

    expect(await ask()).toEqual({
      at: AT.toISOString(),
      windowMinutes: 120,
      environment: "prod",
      suspects: [],
    });
  });

  it("describes a suspect in the documented shape", async () => {
    const { deploy, github, ask } = setup();
    await deploy({ sha: sha("old"), deployedAt: daysBefore(2) });
    await deploy({
      sha: sha("new"),
      version: "v1.4.2",
      deployedBy: "ankon",
      deployedAt: minutesBefore(12),
    });
    github.whenCompare(REPO, sha("old"), sha("new"), aCompare({ aheadBy: 5 }));

    const result = await ask();

    expect(result.suspects).toEqual([
      {
        rank: 1,
        score: expect.closeTo(0.871, 3) as number,
        service: "api",
        environment: "prod",
        sha: sha("new"),
        shortSha: sha("new").slice(0, 7),
        version: "v1.4.2",
        kind: "deploy",
        deployedAt: minutesBefore(12).toISOString(),
        deployedBy: "ankon",
        minutesBefore: 12,
        previousSha: sha("old"),
        commitCount: 5,
      },
    ]);
  });

  it("writes `at` as an ISO instant whatever offset it was given in", async () => {
    const { ask } = setup();

    const result = await ask({ at: new Date("2026-12-18T11:00:00+01:00") });

    expect(result.at).toBe("2026-12-18T10:00:00.000Z");
  });

  it("returns at most 10 suspects", async () => {
    const { deploy, ask } = setup();
    for (let i = 0; i < 12; i++) {
      await deploy({
        service: `svc${String(i).padStart(2, "0")}`,
        sha: sha(`s${i}`),
        deployedAt: minutesBefore(i + 1),
      });
    }

    expect((await ask()).suspects).toHaveLength(10);
  });
});

describe("changes: the window and the environment", () => {
  it("includes a deploy exactly at the start and exactly at the end of the window", async () => {
    const { deploy, ask } = setup();
    await deploy({ sha: sha("start"), deployedAt: minutesBefore(120) });
    await deploy({ sha: sha("end"), deployedAt: AT });

    const result = await ask();

    expect(result.suspects.map((s) => s.sha).sort()).toEqual([sha("end"), sha("start")].sort());
  });

  it("leaves out a deploy a millisecond outside either end", async () => {
    const { deploy, ask } = setup();
    await deploy({ sha: sha("early"), deployedAt: new Date(minutesBefore(120).getTime() - 1) });
    await deploy({ sha: sha("late"), deployedAt: new Date(AT.getTime() + 1) });

    expect((await ask()).suspects).toEqual([]);
  });

  it("uses the window the caller gives", async () => {
    const { deploy, ask } = setup();
    await deploy({ sha: sha("a"), deployedAt: minutesBefore(30) });

    expect((await ask({ windowMinutes: 10 })).suspects).toEqual([]);
    expect((await ask({ windowMinutes: 60 })).suspects).toHaveLength(1);
  });

  it("looks at the last environment in ENV_ORDER unless told otherwise", async () => {
    const { deploy, ask } = setup();
    await deploy({ environment: "prod", sha: sha("p"), deployedAt: minutesBefore(5) });
    await deploy({ environment: "staging", sha: sha("s"), deployedAt: minutesBefore(5) });

    expect((await ask()).suspects.map((s) => s.sha)).toEqual([sha("p")]);
    expect((await ask({ environment: "staging" })).suspects.map((s) => s.sha)).toEqual([sha("s")]);
  });

  it("follows ENV_ORDER for the default", async () => {
    const { deploy, ask } = setup({ config: { ENV_ORDER: "test,live" } });
    await deploy({ environment: "live", sha: sha("l"), deployedAt: minutesBefore(5) });

    const result = await ask();

    expect(result.environment).toBe("live");
    expect(result.suspects).toHaveLength(1);
  });

  it("leaves out a deploy that failed", async () => {
    const { deploy, ask } = setup();
    await deploy({ sha: sha("bad"), status: "failed", deployedAt: minutesBefore(5) });

    expect((await ask()).suspects).toEqual([]);
  });

  it("refuses a time in the future, naming `at`", async () => {
    const { changes } = setup();
    const future = new Date(NOW.getTime() + 1);

    const attempt = changes.changes({ at: future, windowMinutes: 120 });

    await expect(attempt).rejects.toBeInstanceOf(ValidationError);
    await expect(attempt).rejects.toMatchObject({
      details: [{ path: "at", message: "must not be in the future" }],
    });
  });

  it("accepts a time that is exactly now", async () => {
    const { changes } = setup();

    await expect(changes.changes({ at: NOW, windowMinutes: 120 })).resolves.toBeDefined();
  });
});

describe("changes: how suspects are ordered", () => {
  it("puts the most recent deploy first", async () => {
    const { deploy, ask } = setup();
    await deploy({ service: "old", sha: sha("o"), deployedAt: minutesBefore(100) });
    await deploy({ service: "new", sha: sha("n"), deployedAt: minutesBefore(10) });

    expect((await ask()).suspects.map((s) => [s.rank, s.service])).toEqual([
      [1, "new"],
      [2, "old"],
    ]);
  });

  it("ranks a rollback below a deploy made at the same moment", async () => {
    const { deploy, ask } = setup();
    await deploy({ service: "rolled", sha: sha("a"), deployedAt: daysBefore(3) });
    await deploy({ service: "rolled", sha: sha("b"), deployedAt: daysBefore(2) });
    await deploy({ service: "rolled", sha: sha("a"), deployedAt: minutesBefore(20) });
    await deploy({ service: "fresh", sha: sha("c"), deployedAt: minutesBefore(20) });

    const result = await ask();

    expect(result.suspects.map((s) => [s.service, s.kind])).toEqual([
      ["fresh", "deploy"],
      ["rolled", "rollback"],
    ]);
  });

  it("boosts the named service without hiding the others", async () => {
    const { deploy, ask } = setup();
    await deploy({ service: "other", sha: sha("o"), deployedAt: minutesBefore(10) });
    await deploy({ service: "mine", sha: sha("m"), deployedAt: minutesBefore(30) });

    const plain = await ask();
    const boosted = await ask({ service: "mine" });

    expect(plain.suspects.map((s) => s.service)).toEqual(["other", "mine"]);
    expect(boosted.suspects.map((s) => s.service)).toEqual(["mine", "other"]);
  });

  it("takes every service's deploys into account", async () => {
    const { deploy, ask } = setup();
    for (const service of ["a", "b", "c"]) {
      await deploy({ service, sha: sha(service), deployedAt: minutesBefore(5) });
    }

    expect((await ask()).suspects.map((s) => s.service)).toEqual(["a", "b", "c"]);
  });
});

async function withPreviousForTruncation() {
  const world = setup();
  await world.deploy({ sha: sha("old"), deployedAt: daysBefore(1) });
  await world.deploy({ sha: sha("new"), deployedAt: minutesBefore(10) });
  return world;
}

describe("changes: how many commits each deploy brought", () => {
  async function withPrevious() {
    const world = setup();
    await world.deploy({ sha: sha("old"), deployedAt: daysBefore(1) });
    await world.deploy({ sha: sha("new"), deployedAt: minutesBefore(10) });
    return world;
  }

  it.each([
    { status: "ahead", aheadBy: 7, expected: 7 },
    { status: "identical", aheadBy: 0, expected: 0 },
    { status: "behind", aheadBy: 0, expected: null },
    { status: "diverged", aheadBy: 2, expected: null },
  ] as const)(
    "is $expected when the deployed sha is $status of the previous one",
    async ({ status, aheadBy, expected }) => {
      const world = await withPrevious();
      world.github.whenCompare(REPO, sha("old"), sha("new"), aCompare({ status, aheadBy }));

      expect((await world.ask()).suspects[0]?.commitCount).toBe(expected);
    },
  );

  it("asks GitHub about the service's own repo, previous sha first", async () => {
    const world = setup();
    await world.deploy({
      service: "web",
      repo: "acme/web",
      sha: sha("old"),
      deployedAt: daysBefore(1),
    });
    await world.deploy({
      service: "web",
      repo: "acme/web",
      sha: sha("new"),
      deployedAt: minutesBefore(10),
    });
    world.github.whenCompare("acme/web", sha("old"), sha("new"), aCompare());

    await world.ask();

    expect(world.github.calls.compare).toEqual([
      { repo: "acme/web", base: sha("old"), head: sha("new") },
    ]);
  });

  it("uses the real number of commits ahead when GitHub listed only the first 250", async () => {
    const world = await withPreviousForTruncation();
    const commits = Array.from({ length: 250 }, () => aCommit());
    world.github.whenCompare(
      REPO,
      sha("old"),
      sha("new"),
      aCompare({ aheadBy: 300, totalCommits: 300, commits }),
    );

    expect((await world.ask()).suspects[0]?.commitCount).toBe(300);
  });

  it("asks about each service's own repo when services live in different repos", async () => {
    const world = setup();
    await world.deploy({
      service: "api",
      repo: REPO,
      sha: sha("a-old"),
      deployedAt: daysBefore(1),
    });
    await world.deploy({
      service: "api",
      repo: REPO,
      sha: sha("a-new"),
      deployedAt: minutesBefore(5),
    });
    await world.deploy({
      service: "web",
      repo: "acme/web",
      sha: sha("w-old"),
      deployedAt: daysBefore(1),
    });
    await world.deploy({
      service: "web",
      repo: "acme/web",
      sha: sha("w-new"),
      deployedAt: minutesBefore(8),
    });
    world.github.whenCompare(REPO, sha("a-old"), sha("a-new"), aCompare({ aheadBy: 2 }));
    world.github.whenCompare("acme/web", sha("w-old"), sha("w-new"), aCompare({ aheadBy: 6 }));

    const result = await world.ask();

    expect(result.suspects.map((s) => [s.service, s.commitCount])).toEqual([
      ["api", 2],
      ["web", 6],
    ]);
  });

  it("stops its time budget's timer when it is done, so nothing is left running", async () => {
    let cancelled = false;
    const deadline = (): Deadline => ({
      expired: new Promise<void>(() => {}),
      cancel: () => (cancelled = true),
    });
    const world = setup({ deadline });
    await world.deploy({ sha: sha("only"), deployedAt: minutesBefore(5) });

    await world.ask();

    expect(cancelled).toBe(true);
  });

  it("is null, with no GitHub call, for the first deploy of a service in that environment", async () => {
    const world = setup();
    await world.deploy({ sha: sha("first"), deployedAt: minutesBefore(10) });

    const result = await world.ask();

    expect(result.suspects[0]).toMatchObject({ previousSha: null, commitCount: null });
    expect(world.github.calls.compare).toHaveLength(0);
  });

  it("is null, and the answer is still 200-shaped, when GitHub fails", async () => {
    const world = await withPrevious();
    world.github.whenCompare(REPO, sha("old"), sha("new"), new GitHubUnavailableError());

    const result = await world.ask();

    expect(result.suspects[0]).toMatchObject({ sha: sha("new"), commitCount: null });
    expect(world.errorLogs()).toHaveLength(0);
  });

  it("is null for an error nobody expected, and that is logged at error level", async () => {
    const world = await withPrevious();
    world.github.whenCompare(REPO, sha("old"), sha("new"), new Error("nobody planned for this"));

    const result = await world.ask();

    expect(result.suspects[0]?.commitCount).toBeNull();
    expect(world.errorLogs()).toHaveLength(1);
  });

  it("asks only about the top 5 suspects", async () => {
    const world = setup();
    for (let i = 0; i < 7; i++) {
      const service = `svc${i}`;
      await world.deploy({ service, sha: sha(`old${i}`), deployedAt: daysBefore(1) });
      await world.deploy({ service, sha: sha(`new${i}`), deployedAt: minutesBefore(i + 1) });
      world.github.whenCompare(REPO, sha(`old${i}`), sha(`new${i}`), aCompare({ aheadBy: 1 }));
    }

    const result = await world.ask();

    expect(result.suspects).toHaveLength(7);
    expect(world.github.calls.compare).toHaveLength(5);
    expect(result.suspects.map((s) => s.commitCount)).toEqual([1, 1, 1, 1, 1, null, null]);
  });

  it("leaves the count null for suspects still waiting when the time budget ends", async () => {
    let expire = () => {};
    const deadline = (): Deadline => ({
      expired: new Promise<void>((resolve) => (expire = resolve)),
      cancel: () => {},
    });
    const world = setup({ deadline });
    for (const service of ["fast", "slow"]) {
      await world.deploy({ service, sha: sha(`old-${service}`), deployedAt: daysBefore(1) });
    }
    await world.deploy({ service: "fast", sha: sha("new-fast"), deployedAt: minutesBefore(5) });
    await world.deploy({ service: "slow", sha: sha("new-slow"), deployedAt: minutesBefore(10) });
    world.github.whenCompare(REPO, sha("old-fast"), sha("new-fast"), aCompare({ aheadBy: 3 }));
    world.github.whenCompare(REPO, sha("old-slow"), sha("new-slow"), new Promise(() => {}));

    const pending = world.ask();
    await new Promise((resolve) => setImmediate(resolve));
    expire();
    const result = await pending;

    expect(result.suspects.map((s) => [s.service, s.commitCount])).toEqual([
      ["fast", 3],
      ["slow", null],
    ]);
  });
});

describe("changes: what it asks the database for", () => {
  it("reads events only up to `at`, since later ones cannot matter", async () => {
    const { repo, ask } = setup();
    const asked: [Date, Date][] = [];
    const original = repo.recentAll.bind(repo);
    repo.recentAll = (since: Date, until: Date) => {
      asked.push([since, until]);
      return original(since, until);
    };

    await ask({ at: minutesBefore(30) });

    expect(asked).toEqual([[daysBefore(90, minutesBefore(30)), minutesBefore(30)]]);
  });

  it("ignores events after `at` even if the database hands them over", async () => {
    const { repo, deploy, ask } = setup();
    await deploy({ sha: sha("in"), deployedAt: minutesBefore(10) });
    await deploy({ sha: sha("later"), deployedAt: new Date(AT.getTime() + 60_000) });
    const original = repo.recentAll.bind(repo);
    repo.recentAll = (since: Date) => original(since, new Date(AT.getTime() + 3_600_000));

    const result = await ask();

    expect(result.suspects.map((s) => s.sha)).toEqual([sha("in")]);
  });

  it("groups a service's events without copying its list once for each event", async () => {
    // Counts the steps of every array iteration during the call. Copying the growing list per
    // event (the old code) is quadratic: millions of steps for 3000 events, against a few tens of
    // thousands when each event is just appended. Failed events keep deriveTimeline's own work out
    // of the count, and no clock is read.
    const { repo, ask } = setup();
    const events = 3000;
    for (let i = 0; i < events; i++) {
      repo.rows.push(
        aDeployment({ repo: REPO, status: "failed", deployedAt: minutesBefore(1 + (i % 100)) }),
      );
    }
    const original = Array.prototype[Symbol.iterator];
    let steps = 0;
    Array.prototype[Symbol.iterator] = function () {
      const inner = original.call(this) as IterableIterator<unknown>;
      return {
        next: () => {
          steps += 1;
          return inner.next();
        },
        [Symbol.iterator]() {
          return this;
        },
      } as ReturnType<typeof original>;
    };
    try {
      steps = 0;
      await ask();
    } finally {
      Array.prototype[Symbol.iterator] = original;
    }

    expect(steps).toBeLessThan(20 * events);
  });
});

describe("changes: how far back it can see", () => {
  it("finds deploys around a time long ago, and the deploy before them", async () => {
    const { deploy, github, ask } = setup();
    const longAgo = daysBefore(100, NOW);
    await deploy({ sha: sha("before"), deployedAt: daysBefore(5, longAgo) });
    await deploy({ sha: sha("during"), deployedAt: minutesBefore(10, longAgo) });
    github.whenCompare(REPO, sha("before"), sha("during"), aCompare({ aheadBy: 2 }));

    const result = await ask({ at: longAgo });

    expect(result.suspects[0]).toMatchObject({
      sha: sha("during"),
      previousSha: sha("before"),
      commitCount: 2,
    });
  });

  it("does know a previous deploy 80 days before `at`", async () => {
    const { deploy, github, ask } = setup();
    await deploy({ sha: sha("older"), deployedAt: daysBefore(80) });
    await deploy({ sha: sha("recent"), deployedAt: minutesBefore(10) });
    github.whenCompare(REPO, sha("older"), sha("recent"), aCompare({ aheadBy: 9 }));

    const result = await ask();

    expect(result.suspects[0]).toMatchObject({ previousSha: sha("older"), commitCount: 9 });
  });

  it("does not know a previous deploy more than 90 days before `at`", async () => {
    const { deploy, github, ask } = setup();
    await deploy({ sha: sha("ancient"), deployedAt: daysBefore(95) });
    await deploy({ sha: sha("recent"), deployedAt: minutesBefore(10) });

    const result = await ask();

    expect(result.suspects[0]).toMatchObject({ previousSha: null, commitCount: null });
    expect(github.calls.compare).toHaveLength(0);
  });
});
