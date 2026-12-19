import type { OverviewResponse } from "@shipwatch/shared";
import type { Config } from "../config.js";
import type { Logger } from "../logger.js";
import type { CompareService } from "./compare.js";
import { systemDeadline, type MakeDeadline } from "./deadline.js";
import { loadEnvironments, loadFacts } from "./history.js";
import type { Clock, DeploymentsRepo } from "./ports.js";
import { buildServiceView } from "./serviceView.js";

/** One time budget for the whole overview; pairs still waiting when it ends show as unavailable. */
export const OVERVIEW_BUDGET_MS = 8000;

export interface OverviewService {
  /** `log` is the request's logger, so what happens here carries the request id. */
  build(log?: Logger): Promise<OverviewResponse>;
}

export function createOverviewService(deps: {
  deploymentsRepo: DeploymentsRepo;
  compare: CompareService;
  clock: Clock;
  config: Config;
  logger: Logger;
  deadline?: MakeDeadline;
}): OverviewService {
  const { deploymentsRepo, compare, clock, config } = deps;
  const makeDeadline = deps.deadline ?? systemDeadline;

  return {
    async build(log = deps.logger) {
      const now = clock.now();
      const budget = makeDeadline(OVERVIEW_BUDGET_MS);
      try {
        const [services, environments] = await Promise.all([
          deploymentsRepo.listServices(),
          loadEnvironments(deploymentsRepo, config),
        ]);
        const views = await Promise.all(
          services.map(async ({ name, repo }) => {
            const facts = await loadFacts(deploymentsRepo, name, now);
            return buildServiceView(
              {
                name,
                repo,
                facts,
                environments,
                now,
                includeCommits: false,
                expired: budget.expired,
                log,
              },
              { compare, config },
            );
          }),
        );
        return {
          generatedAt: now.toISOString(),
          environments,
          services: views.map(({ name, repo, cells, promotions }) => ({
            name,
            repo,
            cells,
            promotions: promotions.map(({ from, to, diff }) => ({ from, to, diff })),
          })),
        };
      } finally {
        budget.cancel();
      }
    },
  };
}
