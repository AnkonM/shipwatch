import { DeploymentEventSchema, type DeploymentFact } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aCommit, sha } from "../../test/builders.js";
import { assessAge } from "../domain/staleness.js";
import { deriveTimeline, liveByEnvironment } from "../domain/timeline.js";
import { SeedError, planSeed, type SeedEvent } from "./plan.js";

const ANCHOR = new Date("2026-12-18T12:00:00.000Z");
const REPO = "acme/shop-api";
const DAY = 86_400_000;

/** `count` commits, newest first, each with its own sha. */
const commits = (count: number) =>
  Array.from({ length: count }, (_, i) => aCommit({ sha: sha(`seed${i}`) }));
const COMMITS = commits(40);
const indexOf = (commitSha: string) => COMMITS.findIndex((c) => c.sha === commitSha);

const plan = () => planSeed(COMMITS, REPO, ANCHOR);
const eventsOf = (service: string) => plan().filter((e) => e.service === service);

/** What the grid would show for one service: live commit index per environment, kinds, age. */
function derive(service: string) {
  const facts: DeploymentFact[] = eventsOf(service).map((e, i) => ({
    id: String(i).padStart(4, "0"),
    environment: e.environment,
    sha: e.sha,
    status: e.status,
    deployedAt: new Date(e.deployedAt ?? ""),
    ...(e.version !== undefined && { version: e.version }),
  }));
  const timeline = deriveTimeline(facts);
  return { timeline, live: liveByEnvironment(timeline) };
}
const liveIndex = (service: string, env: string) =>
  indexOf(derive(service).live.get(env)?.live?.sha ?? "");

describe("planSeed: the events", () => {
  it("makes about 30 events", () => {
    expect(plan().length).toBeGreaterThanOrEqual(25);
    expect(plan().length).toBeLessThanOrEqual(35);
  });

  it("makes the same events every time it is given the same input", () => {
    expect(planSeed(COMMITS, REPO, ANCHOR)).toEqual(planSeed(COMMITS, REPO, ANCHOR));
  });

  it("makes events the ingest API would accept, with real shas from the commit list", () => {
    for (const event of plan()) {
      expect(DeploymentEventSchema.safeParse(event).success).toBe(true);
      expect(COMMITS.map((c) => c.sha)).toContain(event.sha);
    }
  });

  it("gives every event its own explicit idempotency key, in the documented form", () => {
    const keys = plan().map((e) => e.idempotencyKey);

    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(key).toMatch(/^seed-acme\/shop-api-(api|web|worker)-(dev|staging|prod)-\d+$/);
      expect(key.length).toBeLessThanOrEqual(128);
    }
  });

  it("numbers keys 1, 2, 3 within each service and environment, oldest first", () => {
    const apiDev = eventsOf("api").filter((e) => e.environment === "dev");

    expect(apiDev.map((e) => e.idempotencyKey)).toEqual(
      apiDev.map((_, i) => `seed-acme/shop-api-api-dev-${i + 1}`),
    );
  });

  it("lowercases the repo in every event and key", () => {
    const events = planSeed(COMMITS, "Acme/Shop-API", ANCHOR);

    expect(new Set(events.map((e) => e.repo))).toEqual(new Set([REPO]));
    expect(events.every((e) => e.idempotencyKey.startsWith("seed-acme/shop-api-"))).toBe(true);
  });

  it("numbers versions so that a newer commit always has a higher one", () => {
    const versionOf = (event: SeedEvent) => Number(event.version.split(".")[1]);
    const byAge = [...new Map(plan().map((e) => [indexOf(e.sha), versionOf(e)])).entries()].sort(
      ([a], [b]) => a - b,
    );

    for (let i = 1; i < byAge.length; i++) {
      expect(byAge[i]?.[1]).toBeLessThan(byAge[i - 1]?.[1] ?? 0);
    }
  });

  it("puts every event in the last 10 days and none after the anchor", () => {
    for (const event of plan()) {
      const at = new Date(event.deployedAt ?? "").getTime();
      expect(at).toBeLessThanOrEqual(ANCHOR.getTime());
      expect(at).toBeGreaterThanOrEqual(ANCHOR.getTime() - 10 * DAY);
    }
  });

  it("lists events oldest first, so they can be ingested in the order they happened", () => {
    const times = plan().map((e) => new Date(e.deployedAt ?? "").getTime());

    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("uses the same version label for the same commit everywhere", () => {
    const byCommit = new Map<string, Set<string | undefined>>();
    for (const e of plan()) byCommit.set(e.sha, (byCommit.get(e.sha) ?? new Set()).add(e.version));

    expect([...byCommit.values()].every((versions) => versions.size === 1)).toBe(true);
  });
});

describe("planSeed: the story it tells", () => {
  it("has three services on one repo", () => {
    expect(new Set(plan().map((e) => e.service))).toEqual(new Set(["api", "web", "worker"]));
    expect(new Set(plan().map((e) => e.repo))).toEqual(new Set([REPO]));
  });

  it("puts dev at the newest commit, staging a few behind and prod about 14 behind", () => {
    expect(liveIndex("api", "dev")).toBe(0);
    expect(liveIndex("api", "staging")).toBe(3);
    expect(liveIndex("api", "prod")).toBe(14);
  });

  it("gives the three services different offsets", () => {
    const stagingOffsets = ["api", "web", "worker"].map((s) => liveIndex(s, "staging"));

    expect(new Set(stagingOffsets).size).toBe(3);
  });

  it("includes exactly one failed deploy, and it does not replace what was live", () => {
    const failed = plan().filter((e) => e.status === "failed");
    const web = derive("web").live.get("dev");

    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ service: "web", environment: "dev" });
    expect(web?.lastAttempt?.sha).toBe(failed[0]?.sha);
    expect(web?.live?.sha).not.toBe(failed[0]?.sha);
  });

  it("includes exactly one rollback, and it is the live version of web's staging", () => {
    const rollbacks = ["api", "web", "worker"].flatMap((s) =>
      derive(s).timeline.filter((e) => e.kind === "rollback"),
    );

    expect(rollbacks).toHaveLength(1);
    expect(derive("web").live.get("staging")?.live?.kind).toBe("rollback");
  });

  it("makes exactly one service stale in a non-final environment", () => {
    const staleServices = ["api", "web", "worker"].filter((service) =>
      ["dev", "staging"].some((env) => {
        const live = derive(service).live.get(env)?.live;
        return (
          live &&
          assessAge(live.deployedAt, ANCHOR, { warnDays: 3, staleDays: 7 }).level === "stale"
        );
      }),
    );

    expect(staleServices).toEqual(["worker"]);
  });

  it("keeps the other services fresh enough that nothing else is even in the warn range", () => {
    for (const service of ["api", "web"]) {
      for (const env of ["dev", "staging"]) {
        const live = derive(service).live.get(env)?.live;
        expect(
          assessAge(live?.deployedAt ?? ANCHOR, ANCHOR, { warnDays: 3, staleDays: 7 }).level,
        ).toBe("ok");
      }
    }
  });
});

describe("planSeed: input it cannot use", () => {
  it("asks for more history when the repo has fewer than 30 commits", () => {
    expect(() => planSeed(commits(29), REPO, ANCHOR)).toThrow(SeedError);
    expect(() => planSeed(commits(29), REPO, ANCHOR)).toThrow(/at least 30 commits/);
    expect(() => planSeed(commits(30), REPO, ANCHOR)).not.toThrow();
  });
});

// Type-level check that the plan's events are what ingest takes.
const _typeCheck: SeedEvent[] = [];
void _typeCheck;
