import type { ServiceDetailResponse, TimelineEntry } from "@shipwatch/shared";
import type { Config } from "../config.js";
import { pageTimeline, type TimelineCursor } from "../domain/pagination.js";
import { shortSha } from "../domain/sha.js";
import { deriveTimeline } from "../domain/timeline.js";
import { NotFoundError } from "../errors.js";
import type { Logger } from "../logger.js";
import type { CompareService } from "./compare.js";
import { systemDeadline, type MakeDeadline } from "./deadline.js";
import { loadEnvironments, loadFacts } from "./history.js";
import { OVERVIEW_BUDGET_MS } from "./overview.js";
import type { Clock, DeploymentsRepo } from "./ports.js";
import { buildServiceView } from "./serviceView.js";

export interface TimelineQuery {
  environment?: string | undefined;
  limit: number;
  before: TimelineCursor | null;
}

/** One timeline entry as the API shows it (dates as ISO text). */
export interface TimelineEntryView {
  id: string;
  environment: string;
  sha: string;
  shortSha: string;
  version?: string;
  status: TimelineEntry["status"];
  kind: TimelineEntry["kind"];
  deployedAt: string;
  deployedBy?: string;
}

export interface TimelinePageView {
  entries: TimelineEntryView[];
  /** Where the next page starts, or null on the last one. The HTTP layer turns it into a cursor. */
  next: TimelineCursor | null;
}

export interface ServiceDetailService {
  get(name: string, log?: Logger): Promise<ServiceDetailResponse>;
  timeline(name: string, query: TimelineQuery): Promise<TimelinePageView>;
}

function toView(entry: TimelineEntry): TimelineEntryView {
  return {
    id: entry.id,
    environment: entry.environment,
    sha: entry.sha,
    shortSha: shortSha(entry.sha),
    ...(entry.version !== undefined && { version: entry.version }),
    status: entry.status,
    kind: entry.kind,
    deployedAt: entry.deployedAt.toISOString(),
    ...(entry.deployedBy !== undefined && { deployedBy: entry.deployedBy }),
  };
}

export function createServiceDetailService(deps: {
  deploymentsRepo: DeploymentsRepo;
  compare: CompareService;
  clock: Clock;
  config: Config;
  logger: Logger;
  deadline?: MakeDeadline;
}): ServiceDetailService {
  const { deploymentsRepo, compare, clock, config } = deps;
  const makeDeadline = deps.deadline ?? systemDeadline;

  /** A service exists once it has an event; its repo is the one its first event named. */
  async function repoOrNotFound(name: string): Promise<string> {
    const repo = await deploymentsRepo.repoForService(name);
    if (repo === null) throw new NotFoundError("Service not found");
    return repo;
  }

  return {
    async get(name, log = deps.logger) {
      const now = clock.now();
      const repo = await repoOrNotFound(name);
      const budget = makeDeadline(OVERVIEW_BUDGET_MS);
      try {
        const [facts, environments] = await Promise.all([
          loadFacts(deploymentsRepo, name, now),
          loadEnvironments(deploymentsRepo, config),
        ]);
        return await buildServiceView(
          {
            name,
            repo,
            facts,
            environments,
            now,
            includeCommits: true,
            expired: budget.expired,
            log,
          },
          { compare, config },
        );
      } finally {
        budget.cancel();
      }
    },

    async timeline(name, query) {
      await repoOrNotFound(name);
      const facts = await loadFacts(deploymentsRepo, name, clock.now());
      // Kinds come from the whole history; the environment filter only narrows what is listed.
      const newestFirst = deriveTimeline(facts)
        .filter((e) => query.environment === undefined || e.environment === query.environment)
        .reverse();
      const page = pageTimeline(newestFirst, query.before, query.limit);
      return { entries: page.entries.map(toView), next: page.next };
    },
  };
}
