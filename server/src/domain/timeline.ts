import type { DeploymentFact, TimelineEntry, TimelineKind } from "@shipwatch/shared";

export interface EnvironmentState {
  /** Latest successful deploy, or null if the environment never had one. */
  live: TimelineEntry | null;
  /** Latest failed attempt newer than `live` (any failure if nothing is live), else null. */
  lastAttempt: TimelineEntry | null;
}

/** Chronological order with a deterministic tie-break, so input order never matters (invariant 1). */
function byTimeThenId(a: DeploymentFact, b: DeploymentFact): number {
  const byTime = a.deployedAt.getTime() - b.deployedAt.getTime();
  if (byTime !== 0) return byTime;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function classify(fact: DeploymentFact, earlierSuccessShas: readonly string[]): TimelineKind {
  if (fact.status === "failed") return "failed";
  if (earlierSuccessShas.at(-1) === fact.sha) return "redeploy";
  // Any older success with this sha counts, so a roll-forward to an earlier sha is also labelled
  // "rollback": the known limitation documented in ADR-0002.
  if (earlierSuccessShas.includes(fact.sha)) return "rollback";
  return "deploy";
}

/** Classifies one service's deployment facts per environment (docs/04 §2), oldest first. */
export function deriveTimeline(facts: readonly DeploymentFact[]): TimelineEntry[] {
  const successShasByEnv = new Map<string, string[]>();
  return [...facts].sort(byTimeThenId).map((fact) => {
    const earlier = successShasByEnv.get(fact.environment) ?? [];
    const kind = classify(fact, earlier);
    if (fact.status === "success") successShasByEnv.set(fact.environment, [...earlier, fact.sha]);
    return { ...fact, kind };
  });
}

/** Live version and pending failure per environment. Expects a timeline from `deriveTimeline`. */
export function liveByEnvironment(
  timeline: readonly TimelineEntry[],
): Map<string, EnvironmentState> {
  const states = new Map<string, EnvironmentState>();
  for (const entry of timeline) {
    const state = states.get(entry.environment) ?? { live: null, lastAttempt: null };
    states.set(
      entry.environment,
      entry.status === "success"
        ? { live: entry, lastAttempt: null }
        : { ...state, lastAttempt: entry },
    );
  }
  return states;
}

/** The success immediately before `entry` in the same environment, or null. */
export function previousSuccess(
  timeline: readonly TimelineEntry[],
  entry: TimelineEntry,
): TimelineEntry | null {
  const index = timeline.findIndex((candidate) => candidate.id === entry.id);
  for (let i = index - 1; i >= 0; i--) {
    const candidate = timeline[i];
    if (candidate?.environment === entry.environment && candidate.status === "success") {
      return candidate;
    }
  }
  return null;
}

/**
 * Each entry with the sha of the success immediately before it in its environment (null if none),
 * in one pass. Same answer as `previousSuccess` for every entry, without rescanning the list for
 * each one. Expects a timeline from `deriveTimeline`.
 */
export function withPreviousSha(
  timeline: readonly TimelineEntry[],
): (TimelineEntry & { previousSha: string | null })[] {
  const lastSuccess = new Map<string, string>();
  return timeline.map((entry) => {
    const previousSha = lastSuccess.get(entry.environment) ?? null;
    if (entry.status === "success") lastSuccess.set(entry.environment, entry.sha);
    return { ...entry, previousSha };
  });
}
