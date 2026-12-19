import type { Cell, DeploymentFact, DiffSummary, PendingCommit } from "@shipwatch/shared";
import type { Config } from "../config.js";
import { adjacentPairs } from "../domain/envOrder.js";
import { summarizeCompare, toPendingCommit } from "../domain/pending.js";
import { shortSha } from "../domain/sha.js";
import { assessAge } from "../domain/staleness.js";
import { deriveTimeline, liveByEnvironment, type EnvironmentState } from "../domain/timeline.js";
import type { Logger } from "../logger.js";
import type { CompareService } from "./compare.js";
import { GitHubError } from "./ports.js";

/** docs/03: the service page lists at most this many pending commits per promotion. */
export const MAX_PENDING_COMMITS = 50;

export interface Promotion {
  from: string;
  to: string;
  diff: DiffSummary;
  /** Oldest first; empty unless `diff.state` is "ahead" and the caller asked for commits. */
  commits: PendingCommit[];
}

export interface ServiceView {
  name: string;
  repo: string;
  cells: Cell[];
  promotions: Promotion[];
}

const UNAVAILABLE: DiffSummary = { state: "unavailable", level: "none" };
const UNKNOWN: DiffSummary = { state: "unknown", level: "none" };
const IN_SYNC: DiffSummary = { state: "in_sync", level: "ok" };

function buildCell(
  environment: string,
  state: EnvironmentState | undefined,
  isFinal: boolean,
  now: Date,
  config: Config,
): Cell {
  const live = state?.live ?? null;
  const lastAttempt = state?.lastAttempt ?? null;
  const age = live
    ? assessAge(live.deployedAt, now, config.age)
    : { days: 0, level: "none" as const };
  return {
    environment,
    live: live && {
      sha: live.sha,
      shortSha: shortSha(live.sha),
      ...(live.version !== undefined && { version: live.version }),
      deployedAt: live.deployedAt.toISOString(),
      ...(live.deployedBy !== undefined && { deployedBy: live.deployedBy }),
      // liveByEnvironment only ever makes a successful entry live, and a success is never "failed".
      kind: live.kind as "deploy" | "redeploy" | "rollback",
    },
    // The final environment has nowhere to be promoted to, so its age is shown but never judged.
    age: { days: age.days, level: isFinal ? "none" : age.level },
    lastAttempt: lastAttempt && {
      status: "failed",
      at: lastAttempt.deployedAt.toISOString(),
      sha: lastAttempt.sha,
    },
  };
}

/**
 * Cells and promotions for one service, shared by the overview and the service page so the two can
 * never disagree. `expired` is the request's time budget: a compare that has not finished by then
 * is shown as unavailable. Any failure of a compare degrades that one pair, never the response.
 */
export async function buildServiceView(
  input: {
    name: string;
    repo: string;
    facts: readonly DeploymentFact[];
    environments: readonly string[];
    now: Date;
    includeCommits: boolean;
    expired: Promise<void>;
    log: Logger;
  },
  deps: { compare: CompareService; config: Config },
): Promise<ServiceView> {
  const { name, repo, environments, now, expired, log } = input;
  const states = liveByEnvironment(deriveTimeline(input.facts));
  const finalEnvironment = environments.at(-1);
  const cells = environments.map((env) =>
    buildCell(env, states.get(env), env === finalEnvironment, now, deps.config),
  );

  const promotions = await Promise.all(
    adjacentPairs(environments).map(async ([from, to]): Promise<Promotion> => {
      const source = states.get(from)?.live;
      const target = states.get(to)?.live;
      if (!source || !target) return { from, to, diff: UNKNOWN, commits: [] };
      if (source.sha === target.sha) return { from, to, diff: IN_SYNC, commits: [] };

      // base = what the target runs, head = what the source runs: "ahead" is what is waiting.
      const outcome = await Promise.race([
        deps.compare.compare(repo, target.sha, source.sha).then(
          (result) => ({ result }),
          (error: unknown) => ({ error }),
        ),
        expired.then(() => "timeout" as const),
      ]);

      if (outcome === "timeout") {
        log.warn({ service: name, from, to }, "compare did not finish in the time budget");
        return { from, to, diff: UNAVAILABLE, commits: [] };
      }
      if ("error" in outcome) {
        // GitHub trouble is expected and already logged by the gateway; anything else is a bug or
        // a broken dependency and must be visible.
        if (!(outcome.error instanceof GitHubError)) {
          log.error(
            { err: outcome.error, service: name, from, to },
            "unexpected error comparing; showing the pair as unavailable",
          );
        }
        return { from, to, diff: UNAVAILABLE, commits: [] };
      }
      const diff = summarizeCompare(outcome.result, deps.config.behind);
      const commits =
        input.includeCommits && diff.state === "ahead"
          ? outcome.result.commits.slice(0, MAX_PENDING_COMMITS).map(toPendingCommit)
          : [];
      return { from, to, diff, commits };
    }),
  );

  return { name, repo, cells, promotions };
}
