import type { DeploymentEvent } from "@shipwatch/shared";
import type { RawCommit } from "../domain/types.js";

/** A problem with the input the person running the seed can fix; its message is safe to print. */
export class SeedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedError";
  }
}

/** An event with everything the seed fills in, so nothing is left to chance or to the clock. */
export type SeedEvent = DeploymentEvent & {
  deployedAt: string;
  idempotencyKey: string;
  version: string;
  deployedBy: string;
};

/** One deploy in the story: which commit (0 = newest), how long before the anchor, and how it went. */
type Step = readonly [commitIndex: number, hoursAgo: number, failed?: "failed"];

const HOUR_MS = 3_600_000;
const DAY_H = 24;
const MIN_COMMITS = 30;

/**
 * The demo story, in commits behind the newest and time before the anchor. The three services show
 * different things on the same repo: api is the healthy pipeline (dev at the newest commit, staging
 * 3 behind, prod 14 behind), web has a rollback in staging and a failed deploy in dev, and worker
 * has gone quiet, so its dev and staging are stale.
 */
const STORY: Record<string, Record<string, readonly Step[]>> = {
  api: {
    dev: [
      [18, 9 * DAY_H],
      [12, 7 * DAY_H],
      [8, 5 * DAY_H],
      [4, 2 * DAY_H],
      [0, 3],
    ],
    staging: [
      [20, 9.5 * DAY_H],
      [14, 6 * DAY_H],
      [9, 3 * DAY_H],
      [3, 20],
    ],
    prod: [
      [28, 9 * DAY_H],
      [24, 8 * DAY_H],
      [14, 4 * DAY_H],
    ],
  },
  web: {
    dev: [
      [18, 9 * DAY_H],
      [10, 6 * DAY_H],
      [6, 3 * DAY_H],
      [2, DAY_H],
      [0, 2, "failed"],
    ],
    // 13, then 11, then 13 again: the last one is a rollback.
    staging: [
      [13, 7 * DAY_H],
      [11, 5 * DAY_H],
      [13, 2 * DAY_H],
    ],
    prod: [
      [20, 9 * DAY_H],
      [16, 5 * DAY_H],
    ],
  },
  worker: {
    dev: [
      [20, 9.5 * DAY_H],
      [15, 9 * DAY_H],
    ],
    staging: [
      [22, 9 * DAY_H],
      [18, 8.5 * DAY_H],
    ],
    prod: [
      [26, 9 * DAY_H],
      [20, 8 * DAY_H],
    ],
  },
};

/**
 * Turns a repo's recent commits (newest first) into about 30 deployment events over the last 10
 * days before `anchor`. It reads no clock and no randomness: the same input gives the same events
 * with the same explicit idempotency keys, so running the seed twice changes nothing.
 */
export function planSeed(commits: readonly RawCommit[], repo: string, anchor: Date): SeedEvent[] {
  if (commits.length < MIN_COMMITS) {
    throw new SeedError(
      `Seeding needs at least ${MIN_COMMITS} commits and ${repo} has ${commits.length}. Pick a repository with more history.`,
    );
  }
  const name = repo.toLowerCase();
  const events: SeedEvent[] = [];
  for (const [service, environments] of Object.entries(STORY)) {
    for (const [environment, steps] of Object.entries(environments)) {
      steps.forEach(([index, hoursAgo, failed], i) => {
        const commit = commits[index];
        if (!commit) throw new SeedError(`Commit ${index} is missing from the list.`);
        events.push({
          service,
          repo: name,
          environment,
          sha: commit.sha.toLowerCase(),
          version: `v0.${commits.length - index}.0`,
          status: failed ?? "success",
          deployedAt: new Date(anchor.getTime() - hoursAgo * HOUR_MS).toISOString(),
          deployedBy: "seed",
          idempotencyKey: `seed-${name}-${service}-${environment}-${i + 1}`,
        });
      });
    }
  }
  // Array.sort is stable, so equal times keep the story order.
  return events.sort((a, b) => a.deployedAt.localeCompare(b.deployedAt));
}
