import type { DeploymentFact } from "@shipwatch/shared";
import type { Config } from "../config.js";
import { orderEnvironments } from "../domain/envOrder.js";
import type { DeploymentsRepo } from "./ports.js";

/**
 * How far back reads look (ADR-0006). A fixed constant, not a setting: rollback and redeploy
 * labels need history, but not unlimited history.
 */
export const HISTORY_WINDOW_DAYS = 90;

const DAY_MS = 86_400_000;

/**
 * One service's events for reading: the recent window plus each environment's latest success
 * whatever its age, so an environment never shows "not deployed" just because its last deploy was
 * long ago. An event that is in both lists is kept once.
 */
export async function loadFacts(
  repo: DeploymentsRepo,
  service: string,
  now: Date,
): Promise<DeploymentFact[]> {
  const since = new Date(now.getTime() - HISTORY_WINDOW_DAYS * DAY_MS);
  const [recent, latest] = await Promise.all([
    repo.recentByService(service, since),
    repo.latestSuccessByEnvironment(service),
  ]);
  const byId = new Map<string, DeploymentFact>();
  for (const fact of [...recent, ...latest]) byId.set(fact.id, fact);
  return [...byId.values()];
}

/**
 * The environment columns every read endpoint agrees on: the configured ones in their order (even
 * if nothing was deployed there yet, so the next step of the pipeline is visible), then any other
 * environment that appears in the data, alphabetically.
 */
export async function loadEnvironments(repo: DeploymentsRepo, config: Config): Promise<string[]> {
  const seen = await repo.environments();
  return orderEnvironments([...config.envOrder, ...seen], config.envOrder);
}
