import { describe, expect, it } from "vitest";
import { aFact, minutesAfterT0, sha, T0 } from "../../test/builders.js";
import { deepFreeze } from "../../test/deepFreeze.js";
import { DEFAULTS, rankSuspects, type SuspectCandidate } from "./suspects.js";

const at = T0;
const query = { at, windowMinutes: 120, environment: "prod" };

/** A prod deploy of `service`, `minutesBefore` minutes before `at`. */
function candidate(
  service: string,
  minutesBefore: number,
  overrides: Partial<SuspectCandidate> = {},
): SuspectCandidate {
  return {
    ...aFact({
      id: `${service}-${minutesBefore}`,
      environment: "prod",
      sha: sha(service),
      deployedAt: minutesAfterT0(-minutesBefore),
    }),
    kind: "deploy",
    service,
    previousSha: sha("prev"),
    ...overrides,
  };
}

const rank = (
  candidates: SuspectCandidate[],
  q: Partial<typeof query> & { service?: string } = {},
) => rankSuspects(deepFreeze(candidates), { ...query, ...q });
const services = (candidates: SuspectCandidate[], q = {}) =>
  rank(candidates, q).map((s) => s.service);

describe("DEFAULTS", () => {
  it("documents the scoring constants in one exported value", () => {
    expect(DEFAULTS).toEqual({
      halfLifeMinutes: 60,
      weights: { deploy: 1.0, rollback: 0.7, redeploy: 0.2 },
      serviceBoost: 1.5,
      limit: 10,
    });
  });

  it("cannot be changed at runtime", () => {
    expect(Object.isFrozen(DEFAULTS)).toBe(true);
    expect(Object.isFrozen(DEFAULTS.weights)).toBe(true);
  });
});

describe("rankSuspects", () => {
  it("ranks a deploy 10 minutes before above one 100 minutes before", () => {
    expect(services([candidate("far", 100), candidate("near", 10)])).toEqual(["near", "far"]);
  });

  it("ranks a deploy above a redeploy at the same time", () => {
    const list = [candidate("re", 30, { kind: "redeploy" }), candidate("new", 30)];
    expect(services(list)).toEqual(["new", "re"]);
  });

  it("weights a rollback between a deploy and a redeploy", () => {
    const list = [
      candidate("re", 30, { kind: "redeploy" }),
      candidate("back", 30, { kind: "rollback" }),
      candidate("new", 30),
    ];
    expect(services(list)).toEqual(["new", "back", "re"]);
  });

  it("excludes a deploy after the incident time", () => {
    expect(services([candidate("later", -1), candidate("before", 5)])).toEqual(["before"]);
  });

  it("includes deploys exactly at the incident time and exactly at the window edge", () => {
    expect(services([candidate("edge", 120), candidate("at", 0)])).toEqual(["at", "edge"]);
  });

  it("excludes a deploy just outside the window", () => {
    expect(services([candidate("old", 121)])).toEqual([]);
  });

  it.each<{ name: string; overrides: Partial<SuspectCandidate> }>([
    { name: "a failed deploy", overrides: { status: "failed", kind: "failed" } },
    { name: "a deploy to another environment", overrides: { environment: "staging" } },
    // rankSuspects is public and its candidates are assembled by the service, so each check must
    // hold on its own even for combinations deriveTimeline never produces.
    { name: "a failed fact labelled deploy", overrides: { status: "failed", kind: "deploy" } },
    { name: "a successful fact labelled failed", overrides: { kind: "failed" } },
  ])("excludes $name", ({ overrides }) => {
    expect(services([candidate("x", 5, overrides)])).toEqual([]);
  });

  it("boosts the filtered service by 1.5 and still lists the others", () => {
    const suspects = rank([candidate("web", 10), candidate("api", 30)], { service: "api" });
    expect(suspects.map((s) => s.service)).toEqual(["api", "web"]);
    expect(suspects[0]?.score).toBeCloseTo(1.5 * 0.5 ** (30 / 60), 3);
  });

  it("returns at most 10 suspects", () => {
    const many = Array.from({ length: 12 }, (_, i) => candidate(`svc-${i}`, i));
    expect(rank(many)).toHaveLength(10);
  });

  it("keeps the 10 highest scores, not the first 10 candidates", () => {
    // Oldest first, so cutting before sorting would keep the two weakest and drop the two best.
    const many = Array.from({ length: 12 }, (_, i) => candidate(`svc-${11 - i}`, 11 - i));
    const kept = rank(many).map((s) => s.service);
    expect(kept).toEqual(Array.from({ length: 10 }, (_, i) => `svc-${i}`));
  });

  it("orders ties on score and time by service name", () => {
    expect(services([candidate("web", 15), candidate("api", 15)])).toEqual(["api", "web"]);
  });

  it("orders equal scores by the more recent deploy first", () => {
    // Exact tie: rollback weighted 0.5 at the incident vs a deploy one half-life (0.5) earlier.
    const cfg = { ...DEFAULTS, weights: { ...DEFAULTS.weights, rollback: 0.5 } };
    const list = [candidate("older", 60), candidate("newer", 0, { kind: "rollback" })];
    const suspects = rankSuspects(deepFreeze(list), query, cfg);
    expect(suspects.map((s) => s.score)).toEqual([0.5, 0.5]);
    expect(suspects.map((s) => s.service)).toEqual(["newer", "older"]);
  });

  it.each([
    { name: "no candidates", candidates: [] as SuspectCandidate[] },
    { name: "no candidates inside the window", candidates: [candidate("old", 500)] },
  ])("returns an empty list for $name", ({ candidates }) => {
    expect(rank(candidates)).toEqual([]);
  });

  it("halves the score every 60 minutes", () => {
    expect(rank([candidate("api", 60)])[0]?.score).toBeCloseTo(0.5, 3);
  });

  it("numbers ranks from 1 and rounds scores to 3 decimals", () => {
    const suspects = rank([candidate("a", 7), candidate("b", 41)]);
    expect(suspects.map((s) => s.rank)).toEqual([1, 2]);
    expect(suspects[1]?.score).toBe(Math.round(0.5 ** (41 / 60) * 1000) / 1000);
  });

  it("reports whole minutes before the incident", () => {
    const precise = candidate("api", 0, { deployedAt: new Date(at.getTime() - 12.6 * 60_000) });
    expect(rank([precise])[0]?.minutesBefore).toBe(13);
  });

  it("carries the deploy details and previous sha into the suspect", () => {
    const deploy = candidate("api", 12, { version: "v1.4.2", deployedBy: "ankon" });
    expect(rank([deploy])[0]).toEqual({
      rank: 1,
      score: 0.871,
      service: "api",
      environment: "prod",
      sha: deploy.sha,
      version: "v1.4.2",
      kind: "deploy",
      deployedAt: deploy.deployedAt,
      deployedBy: "ankon",
      minutesBefore: 12,
      previousSha: sha("prev"),
    });
  });

  it("accepts a custom configuration", () => {
    const cfg = { ...DEFAULTS, limit: 1 };
    const suspects = rankSuspects([candidate("a", 1), candidate("b", 2)], query, cfg);
    expect(suspects.map((s) => s.service)).toEqual(["a"]);
  });

  it("never returns a deploy after the incident time (invariant 3)", () => {
    const spread = [-30, -1, 0, 1, 59, 60, 119, 120, 121].map((m) => candidate(`s${m}`, m));
    for (const windowMinutes of [1, 60, 120, 1440]) {
      for (const suspect of rank(spread, { windowMinutes })) {
        expect(suspect.deployedAt.getTime()).toBeLessThanOrEqual(at.getTime());
      }
    }
  });
});
