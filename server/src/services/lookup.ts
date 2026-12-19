import type { LookupResponse } from "@shipwatch/shared";
import type { Config } from "../config.js";
import { isContained } from "../domain/containment.js";
import { shortSha } from "../domain/sha.js";
import { deriveTimeline, liveByEnvironment } from "../domain/timeline.js";
import { NotFoundError, UpstreamError } from "../errors.js";
import type { Logger } from "../logger.js";
import type { CompareService } from "./compare.js";
import { READ_BUDGET_MS, systemDeadline, type MakeDeadline } from "./deadline.js";
import { loadEnvironments, loadFacts } from "./history.js";
import {
  GitHubError,
  GitHubNotFoundError,
  type Clock,
  type DeploymentsRepo,
  type GitHubGateway,
} from "./ports.js";
import { compareOrDegrade } from "./safeCompare.js";

export interface LookupQuery {
  service: string;
  pr?: number | undefined;
  sha?: string | undefined;
}

export interface LookupService {
  lookup(query: LookupQuery, log?: Logger): Promise<LookupResponse>;
}

type Target = LookupResponse["target"];
type Environment = LookupResponse["environments"][number];

/** A GitHub failure while finding the target: not found is a 404, anything else a 502. */
function targetError(err: unknown, what: string): never {
  if (err instanceof GitHubNotFoundError) throw new NotFoundError(`${what} not found`);
  if (err instanceof GitHubError) {
    throw new UpstreamError(`GitHub could not be reached to look up the ${what.toLowerCase()}`);
  }
  throw err;
}

export function createLookupService(deps: {
  deploymentsRepo: DeploymentsRepo;
  gateway: GitHubGateway;
  compare: CompareService;
  clock: Clock;
  config: Config;
  logger: Logger;
  deadline?: MakeDeadline;
}): LookupService {
  const { deploymentsRepo, gateway, compare, clock, config } = deps;
  const makeDeadline = deps.deadline ?? systemDeadline;

  /** What the question is about: a merged PR's merge commit, an unmerged PR's head, or a commit. */
  async function findTarget(
    repo: string,
    query: LookupQuery,
  ): Promise<{ target: Target; merged: boolean }> {
    if (query.pr !== undefined) {
      const pr = await gateway.getPullRequest(repo, query.pr).catch((err: unknown) => {
        return targetError(err, "Pull request");
      });
      const base = { prNumber: pr.number, title: pr.title };
      if (!pr.merged) {
        return {
          target: { sha: pr.headSha, shortSha: shortSha(pr.headSha), ...base },
          merged: false,
        };
      }
      if (pr.mergeCommitSha === null) {
        throw new UpstreamError("GitHub did not report a merge commit for this pull request");
      }
      return {
        target: { sha: pr.mergeCommitSha, shortSha: shortSha(pr.mergeCommitSha), ...base },
        merged: true,
      };
    }
    // The route guarantees exactly one of `pr` and `sha`, so after the PR branch above it is `sha`.
    const ref = (query.sha ?? "").toLowerCase();
    const full =
      ref.length === 40
        ? ref
        : await gateway.resolveSha(repo, ref).catch((err: unknown) => targetError(err, "Commit"));
    return { target: { sha: full, shortSha: shortSha(full) }, merged: true };
  }

  return {
    async lookup(query, log = deps.logger) {
      const now = clock.now();
      const repo = await deploymentsRepo.repoForService(query.service);
      if (repo === null) throw new NotFoundError("Service not found");

      const { target, merged } = await findTarget(repo, query);
      if (!merged) {
        return { service: query.service, target, state: "not_merged", environments: [] };
      }

      const [names, facts] = await Promise.all([
        loadEnvironments(deploymentsRepo, config),
        loadFacts(deploymentsRepo, query.service, now),
      ]);
      const states = liveByEnvironment(deriveTimeline(facts));
      const budget = makeDeadline(READ_BUDGET_MS);
      try {
        const environments = await Promise.all(
          names.map(async (environment): Promise<Environment> => {
            const live = states.get(environment)?.live;
            if (!live) {
              return { environment, deployedSha: null, contained: null, reason: "no_deploy" };
            }
            if (live.sha === target.sha) {
              return { environment, deployedSha: live.sha, contained: true };
            }
            // base = the change, head = what runs there: if head is ahead of base, it is in there.
            const outcome = await compareOrDegrade({
              compare,
              repo,
              base: target.sha,
              head: live.sha,
              expired: budget.expired,
              log,
              context: { service: query.service, environment },
            });
            const contained = outcome.ok ? isContained(outcome.result.status) : null;
            return contained === null
              ? { environment, deployedSha: live.sha, contained: null, reason: "unavailable" }
              : { environment, deployedSha: live.sha, contained };
          }),
        );
        return { service: query.service, target, state: "ok", environments };
      } finally {
        budget.cancel();
      }
    },
  };
}
