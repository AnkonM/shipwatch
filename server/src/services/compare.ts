import type { CompareResult } from "../domain/types.js";
import type { Logger } from "../logger.js";
import type { CompareCache, GitHubGateway } from "./ports.js";

export interface CompareService {
  compare(repo: string, base: string, head: string): Promise<CompareResult>;
}

/**
 * compare(base, head) through the cache. A hit never reaches GitHub; a miss asks once, even if
 * several callers ask for the same pair at the same moment, and remembers only a success (ADR-0005).
 * The cache is a speed-up, never a dependency: if Mongo cannot be read or written the answer still
 * comes from GitHub, and the problem goes to the log. GitHub errors pass through unchanged for the
 * caller to turn into `unavailable`.
 */
export function createCompareService(deps: {
  gateway: GitHubGateway;
  cache: CompareCache;
  logger: Logger;
}): CompareService {
  const { gateway, cache, logger } = deps;
  const inFlight = new Map<string, Promise<CompareResult>>();

  async function lookup(repo: string, base: string, head: string): Promise<CompareResult> {
    try {
      const cached = await cache.get(repo, base, head);
      if (cached) return cached;
    } catch (err) {
      logger.warn({ err, repo }, "compare cache could not be read; asking GitHub");
    }
    const result = await gateway.compare(repo, base, head);
    try {
      await cache.put(repo, base, head, result);
    } catch (err) {
      logger.warn({ err, repo }, "compare cache could not be written");
    }
    return result;
  }

  return {
    compare(repo, base, head) {
      const key = `${repo}|${base}|${head}`;
      const running = inFlight.get(key);
      if (running) return running;
      // Registered before the first await, so a second caller in the same tick joins this one.
      const started = lookup(repo, base, head).finally(() => inFlight.delete(key));
      inFlight.set(key, started);
      return started;
    },
  };
}
