import type { ChangesResponse, DeploymentFact } from "@shipwatch/shared";
import type { Config } from "../config.js";
import { shortSha } from "../domain/sha.js";
import { rankSuspects, type SuspectCandidate } from "../domain/suspects.js";
import { deriveTimeline, withPreviousSha } from "../domain/timeline.js";
import { ValidationError } from "../errors.js";
import type { Logger } from "../logger.js";
import type { CompareService } from "./compare.js";
import { READ_BUDGET_MS, systemDeadline, type MakeDeadline } from "./deadline.js";
import { HISTORY_WINDOW_DAYS } from "./history.js";
import type { Clock, DeploymentsRepo } from "./ports.js";
import { compareOrDegrade } from "./safeCompare.js";

/** Only the top few suspects get a commit count: each one costs a GitHub call. */
const COMMIT_COUNT_FOR_TOP = 5;
const DAY_MS = 86_400_000;

export interface ChangesQuery {
  at: Date;
  windowMinutes: number;
  environment?: string | undefined;
  /** Boosts this service in the ranking; does not hide the others. */
  service?: string | undefined;
}

export interface ChangesService {
  changes(query: ChangesQuery, log?: Logger): Promise<ChangesResponse>;
}

type Suspect = ChangesResponse["suspects"][number];

export function createChangesService(deps: {
  deploymentsRepo: DeploymentsRepo;
  compare: CompareService;
  clock: Clock;
  config: Config;
  logger: Logger;
  deadline?: MakeDeadline;
}): ChangesService {
  const { deploymentsRepo, compare, clock, config } = deps;
  const makeDeadline = deps.deadline ?? systemDeadline;

  return {
    async changes(query, log = deps.logger) {
      if (query.at.getTime() > clock.now().getTime()) {
        throw new ValidationError("Invalid request", [
          { path: "at", message: "must not be in the future" },
        ]);
      }
      const environment = query.environment ?? config.envOrder.at(-1) ?? "";

      // History is read relative to `at`, so a time long ago still sees the deploys around it and
      // the one before them (ADR-0006), as long as that one is within 90 days. Nothing after `at`
      // can matter to what came before it, so it is not read.
      const since = new Date(query.at.getTime() - HISTORY_WINDOW_DAYS * DAY_MS);
      const [services, facts] = await Promise.all([
        deploymentsRepo.listServices(),
        deploymentsRepo.recentAll(since, query.at),
      ]);
      const repoOf = new Map(services.map((s) => [s.name, s.repo]));

      const byService = new Map<string, DeploymentFact[]>();
      for (const { service, ...fact } of facts) {
        // Append, never copy: the list can hold thousands of events.
        const list = byService.get(service);
        if (list) list.push(fact);
        else byService.set(service, [fact]);
      }
      const candidates: SuspectCandidate[] = [...byService].flatMap(([service, serviceFacts]) =>
        withPreviousSha(deriveTimeline(serviceFacts)).map((entry) => ({ ...entry, service })),
      );

      const ranked = rankSuspects(candidates, {
        at: query.at,
        windowMinutes: query.windowMinutes,
        environment,
        ...(query.service !== undefined && { service: query.service }),
      });

      const budget = makeDeadline(READ_BUDGET_MS);
      try {
        const suspects = await Promise.all(
          ranked.map(async (s, index): Promise<Suspect> => {
            const repo = repoOf.get(s.service);
            let commitCount: number | null = null;
            if (index < COMMIT_COUNT_FOR_TOP && s.previousSha !== null && repo !== undefined) {
              const outcome = await compareOrDegrade({
                compare,
                repo,
                base: s.previousSha,
                head: s.sha,
                expired: budget.expired,
                log,
                context: { service: s.service, environment },
              });
              // "ahead" is what this deploy added; a rollback or a split history has no such count.
              if (outcome.ok && outcome.result.status === "ahead")
                commitCount = outcome.result.aheadBy;
              if (outcome.ok && outcome.result.status === "identical") commitCount = 0;
            }
            return {
              rank: s.rank,
              score: s.score,
              service: s.service,
              environment: s.environment,
              sha: s.sha,
              shortSha: shortSha(s.sha),
              ...(s.version !== undefined && { version: s.version }),
              kind: s.kind,
              deployedAt: s.deployedAt.toISOString(),
              ...(s.deployedBy !== undefined && { deployedBy: s.deployedBy }),
              minutesBefore: s.minutesBefore,
              previousSha: s.previousSha,
              commitCount,
            };
          }),
        );
        return {
          at: query.at.toISOString(),
          windowMinutes: query.windowMinutes,
          environment,
          suspects,
        };
      } finally {
        budget.cancel();
      }
    },
  };
}
