import type { DeploymentFact, TimelineKind } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { aFact, minutesAfterT0, sha } from "../../test/builders.js";
import { deepFreeze } from "../../test/deepFreeze.js";
import { permutations } from "../../test/permutations.js";
import { deriveTimeline, liveByEnvironment, previousSuccess, withPreviousSha } from "./timeline.js";

/** One fact: `id`, sha label, minutes after T0, optional overrides. */
function fact(id: string, shaLabel: string, minute: number, extra: Partial<DeploymentFact> = {}) {
  return aFact({ id, sha: sha(shaLabel), deployedAt: minutesAfterT0(minute), ...extra });
}
const failed = { status: "failed" } as const;
const prod = { environment: "prod" } as const;

const kinds = (facts: DeploymentFact[]) => deriveTimeline(deepFreeze(facts)).map((e) => e.kind);
const stagingState = (facts: DeploymentFact[]) =>
  liveByEnvironment(deriveTimeline(deepFreeze(facts))).get("staging");

describe("deriveTimeline kinds", () => {
  it.each<{ name: string; facts: DeploymentFact[]; expected: TimelineKind[] }>([
    {
      name: "labels the first success in an environment a deploy",
      facts: [fact("1", "a", 0)],
      expected: ["deploy"],
    },
    {
      name: "labels a new sha after a success a deploy",
      facts: [fact("1", "a", 0), fact("2", "b", 1)],
      expected: ["deploy", "deploy"],
    },
    {
      name: "labels a repeat of the most recent sha a redeploy",
      facts: [fact("1", "a", 0), fact("2", "a", 1)],
      expected: ["deploy", "redeploy"],
    },
    {
      name: "treats a repeat of an earlier, not most recent, sha as a rollback",
      facts: [fact("1", "a", 0), fact("2", "b", 1), fact("3", "a", 2)],
      expected: ["deploy", "deploy", "rollback"],
    },
    {
      name: "labels a failed attempt as failed",
      facts: [fact("1", "a", 0), fact("2", "b", 1, failed)],
      expected: ["deploy", "failed"],
    },
    {
      name: "classifies each environment independently",
      facts: [fact("1", "a", 0), fact("2", "b", 1, prod)],
      expected: ["deploy", "deploy"],
    },
    {
      // Known limitation (ADR-0002): rolling forward to a previously deployed sha looks like a rollback.
      name: "labels a roll-forward to an earlier sha as a rollback (known limitation)",
      facts: [fact("1", "a", 0), fact("2", "b", 1), fact("3", "a", 2), fact("4", "b", 3)],
      expected: ["deploy", "deploy", "rollback", "rollback"],
    },
  ])("$name", ({ facts, expected }) => {
    expect(kinds(facts)).toEqual(expected);
  });

  it("breaks ties on deployedAt by id", () => {
    const timeline = deriveTimeline(deepFreeze([fact("b", "y", 0), fact("a", "x", 0)]));
    expect(timeline.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("compares ids as plain strings, not numbers", () => {
    const timeline = deriveTimeline(deepFreeze([fact("2", "y", 0), fact("10", "x", 0)]));
    expect(timeline.map((e) => e.id)).toEqual(["10", "2"]);
  });

  it("keeps every field of the original fact on the entry", () => {
    const original = fact("1", "a", 0, { version: "v1.2.0", deployedBy: "ankon" });
    expect(deriveTimeline(deepFreeze([original]))[0]).toEqual({ ...original, kind: "deploy" });
  });

  it("returns an empty timeline for no facts", () => {
    expect(deriveTimeline([])).toEqual([]);
  });
});

describe("deriveTimeline is order-independent (invariant 1)", () => {
  const fixtures: { name: string; facts: DeploymentFact[] }[] = [
    { name: "rollback A, B, A", facts: [fact("1", "a", 0), fact("2", "b", 1), fact("3", "a", 2)] },
    {
      name: "known limitation A, B, A, B",
      facts: [fact("1", "a", 0), fact("2", "b", 1), fact("3", "a", 2), fact("4", "b", 3)],
    },
    {
      name: "failure, redeploy and a second environment",
      facts: [
        fact("1", "a", 0),
        fact("2", "b", 1, failed),
        fact("3", "a", 2),
        fact("4", "c", 1, prod),
      ],
    },
    {
      name: "ties on time resolved by id",
      facts: [fact("1", "a", 5), fact("2", "b", 5), fact("3", "a", 5), fact("4", "c", 6)],
    },
  ];

  it.each(fixtures)("gives the same timeline for every ordering of $name", ({ facts }) => {
    const reference = deriveTimeline(facts);
    for (const ordering of permutations(facts)) {
      const label = `ordering ${ordering.map((f) => f.id).join(",")}`;
      expect(deriveTimeline(deepFreeze(ordering)), label).toEqual(reference);
    }
  });
});

describe("liveByEnvironment", () => {
  it.each([
    {
      name: "makes the latest success live after a forward deploy",
      facts: [fact("1", "a", 0), fact("2", "b", 1)],
      live: "2",
      lastAttempt: null,
    },
    {
      name: "keeps the redeployed sha live",
      facts: [fact("1", "a", 0), fact("2", "a", 1)],
      live: "2",
      lastAttempt: null,
    },
    {
      name: "makes the rolled-back sha live",
      facts: [fact("1", "a", 0), fact("2", "b", 1), fact("3", "a", 2)],
      live: "3",
      lastAttempt: null,
    },
    {
      name: "keeps the previous version live when a deploy fails",
      facts: [fact("1", "a", 0), fact("2", "b", 1, failed)],
      live: "1",
      lastAttempt: "2",
    },
    {
      name: "clears the failed attempt once a later deploy succeeds",
      facts: [fact("1", "a", 0), fact("2", "b", 1, failed), fact("3", "c", 2)],
      live: "3",
      lastAttempt: null,
    },
    {
      name: "has no live version when the only attempt failed",
      facts: [fact("1", "b", 0, failed)],
      live: null,
      lastAttempt: "1",
    },
    {
      name: "reports the most recent of several failures",
      facts: [fact("1", "a", 0), fact("2", "b", 1, failed), fact("3", "c", 2, failed)],
      live: "1",
      lastAttempt: "3",
    },
  ])("$name", ({ facts, live, lastAttempt }) => {
    const state = stagingState(facts);
    expect(state?.live?.id ?? null).toBe(live);
    expect(state?.lastAttempt?.id ?? null).toBe(lastAttempt);
  });

  it("tracks each environment separately", () => {
    const state = liveByEnvironment(deriveTimeline([fact("1", "a", 0), fact("2", "b", 1, prod)]));
    expect(state.get("staging")?.live?.id).toBe("1");
    expect(state.get("prod")?.live?.id).toBe("2");
  });

  it("has no entry for an environment that never had a deploy", () => {
    expect(liveByEnvironment(deriveTimeline([fact("1", "a", 0)])).has("prod")).toBe(false);
  });

  it("never lets a failed fact change the live version (invariant 2)", () => {
    const histories = [
      [fact("1", "a", 0)],
      [fact("1", "a", 0), fact("2", "b", 1), fact("3", "a", 2)],
      [fact("1", "a", 0), fact("2", "b", 1, failed)],
    ];
    for (const history of histories) {
      const before = stagingState(history)?.live ?? null;
      for (const minute of [-1, 1, 10]) {
        const after = stagingState([...history, fact("f", "z", minute, failed)])?.live ?? null;
        expect(after).toEqual(before);
      }
    }
  });
});

describe("previousSuccess", () => {
  const history = [
    fact("1", "a", 0),
    fact("2", "b", 1, prod),
    fact("3", "c", 2, failed),
    fact("4", "d", 3),
  ];
  /** previousSuccess of the entry with `id`, computed over the derived timeline of `history`. */
  function previousOf(id: string, override: Partial<DeploymentFact> = {}) {
    const timeline = deriveTimeline(deepFreeze(history));
    const entry = timeline.find((e) => e.id === id);
    if (!entry) throw new Error(`fixture has no entry ${id}`);
    return previousSuccess(timeline, { ...entry, ...override });
  }

  it("finds the success just before the entry in the same environment, skipping failures", () => {
    expect(previousOf("4")?.id).toBe("1");
  });

  it("returns null for the first success in an environment", () => {
    expect(previousOf("1")).toBeNull();
  });

  it("ignores successes in other environments", () => {
    expect(previousOf("2")).toBeNull();
  });

  it("returns null for an entry that is not in the timeline", () => {
    expect(previousOf("4", { id: "missing" })).toBeNull();
  });
});

describe("deriveTimeline edge cases", () => {
  it.each<{ name: string; facts: DeploymentFact[]; expected: TimelineKind[] }>([
    {
      // Protects: a failed attempt is not a success, so it cannot make a later same-sha deploy a redeploy.
      name: "labels a success a deploy when only a failed attempt used its sha before",
      facts: [fact("1", "b", 0, failed), fact("2", "b", 1)],
      expected: ["failed", "deploy"],
    },
    {
      // Protects: "most recent earlier success" skips failures, so A after A,B(failed) is a redeploy.
      name: "labels a repeat of the last successful sha a redeploy even after a failure in between",
      facts: [fact("1", "a", 0), fact("2", "b", 1, failed), fact("3", "a", 2)],
      expected: ["deploy", "failed", "redeploy"],
    },
    {
      // Protects: sha history is per environment; the same sha in two environments is two first deploys.
      name: "labels the same sha in two environments a deploy in each",
      facts: [fact("1", "a", 0), fact("2", "a", 1, prod)],
      expected: ["deploy", "deploy"],
    },
  ])("$name", ({ facts, expected }) => {
    expect(kinds(facts)).toEqual(expected);
  });

  it("puts a later-timestamped fact after an earlier one even when its id sorts first", () => {
    // Protects: time wins over id; id only breaks exact-time ties.
    const timeline = deriveTimeline(deepFreeze([fact("a", "x", 5), fact("b", "y", 0)]));
    expect(timeline.map((e) => e.id)).toEqual(["b", "a"]);
  });
});

describe("liveByEnvironment edge cases", () => {
  it("keeps a failure in one environment out of another environment's state", () => {
    // Protects: lastAttempt and live are tracked per environment, not per service.
    const states = liveByEnvironment(
      deriveTimeline(deepFreeze([fact("1", "a", 0), fact("2", "b", 1, { ...prod, ...failed })])),
    );
    expect(states.get("staging")?.lastAttempt).toBeNull();
    expect(states.get("prod")?.live).toBeNull();
    expect(states.get("prod")?.lastAttempt?.id).toBe("2");
  });
});

describe("previousSuccess edge cases", () => {
  it("returns the nearest success, not the oldest, for a later entry", () => {
    // Protects: the immediately preceding success, not the oldest one, is returned.
    const timeline = deriveTimeline(
      deepFreeze([
        fact("1", "a", 0),
        fact("2", "a", 1),
        fact("3", "b", 2, failed),
        fact("4", "c", 3, prod),
        fact("5", "a", 4),
      ]),
    );
    const entry = timeline.find((e) => e.id === "5");
    if (!entry) throw new Error("fixture has no entry 5");
    expect(previousSuccess(timeline, entry)?.id).toBe("2");
  });
});

describe("withPreviousSha", () => {
  const previousShas = (facts: DeploymentFact[]) =>
    withPreviousSha(deriveTimeline(deepFreeze(facts))).map((e) => e.previousSha);

  it("is null for the first success in an environment", () => {
    expect(previousShas([fact("1", "a", 1)])).toEqual([null]);
  });

  it("is the sha of the success just before, in the same environment", () => {
    const facts = [fact("1", "a", 1), fact("2", "b", 2), fact("3", "c", 3)];

    expect(previousShas(facts)).toEqual([null, sha("a"), sha("b")]);
  });

  it("keeps environments apart", () => {
    const facts = [
      fact("1", "a", 1),
      fact("2", "x", 2, prod),
      fact("3", "b", 3),
      fact("4", "y", 4, prod),
    ];

    expect(previousShas(facts)).toEqual([null, null, sha("a"), sha("x")]);
  });

  it("skips failed attempts when looking for the previous success, but still gives them one", () => {
    const facts = [fact("1", "a", 1), fact("2", "b", 2, failed), fact("3", "c", 3)];

    expect(previousShas(facts)).toEqual([null, sha("a"), sha("a")]);
  });

  it("gives a redeploy the sha it repeats, and a rollback the one it left", () => {
    const facts = [fact("1", "a", 1), fact("2", "b", 2), fact("3", "b", 3), fact("4", "a", 4)];

    expect(previousShas(facts)).toEqual([null, sha("a"), sha("b"), sha("b")]);
  });

  it("agrees with previousSuccess for every entry", () => {
    const facts = [
      fact("1", "a", 1),
      fact("2", "b", 2, failed),
      fact("3", "x", 3, prod),
      fact("4", "c", 4),
      fact("5", "a", 5),
      fact("6", "y", 6, prod),
    ];
    const timeline = deriveTimeline(facts);

    const expected = timeline.map((e) => previousSuccess(timeline, e)?.sha ?? null);

    expect(withPreviousSha(timeline).map((e) => e.previousSha)).toEqual(expected);
  });

  it("keeps every other field of the entry, and does not change its input", () => {
    const timeline = deepFreeze(deriveTimeline([fact("1", "a", 1)]));

    const [entry] = withPreviousSha(timeline);

    expect(entry).toEqual({ ...timeline[0], previousSha: null });
  });
});
