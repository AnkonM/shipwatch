import type { CompareResult } from "../domain/types.js";
import type { Logger } from "../logger.js";
import type { CompareService } from "./compare.js";
import { GitHubError } from "./ports.js";

export type CompareOutcome = { ok: true; result: CompareResult } | { ok: false };

/**
 * A compare that cannot fail the read it belongs to (docs/02 resilience 3 and 4). It resolves to
 * `{ ok: false }` when GitHub errors, when anything else breaks, or when the request's time budget
 * ends first, so the caller shows that one answer as unavailable and returns the rest. GitHub
 * trouble is expected and the gateway already logged it; any other error is a bug or a broken
 * dependency and is logged at error level with the caller's context. It never rejects.
 */
export async function compareOrDegrade(input: {
  compare: CompareService;
  repo: string;
  base: string;
  head: string;
  /** The request's time budget; see Deadline. */
  expired: Promise<void>;
  log: Logger;
  /** What the log line should say this was for, e.g. the service and environments. */
  context: Record<string, unknown>;
}): Promise<CompareOutcome> {
  const { compare, repo, base, head, expired, log, context } = input;
  const outcome = await Promise.race([
    compare.compare(repo, base, head).then(
      (result) => ({ result }),
      (error: unknown) => ({ error }),
    ),
    expired.then(() => "timeout" as const),
  ]);
  if (outcome === "timeout") {
    log.warn(context, "compare did not finish in the time budget");
    return { ok: false };
  }
  if ("error" in outcome) {
    if (!(outcome.error instanceof GitHubError)) {
      log.error({ err: outcome.error, ...context }, "unexpected error while comparing; degrading");
    }
    return { ok: false };
  }
  return { ok: true, result: outcome.result };
}
