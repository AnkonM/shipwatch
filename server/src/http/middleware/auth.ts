import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import type { Logger } from "../../logger.js";
import { API_KEY_PATTERN, hashApiKey } from "../../services/apiKeys.js";
import type { ApiKeyRepo, Clock } from "../../services/ports.js";
import { UnauthorizedError } from "../../errors.js";

export interface AuthDeps {
  apiKeyRepo: ApiKeyRepo;
  clock: Clock;
  logger: Logger;
}

/** Compares two SHA-256 hex digests in constant time. */
function sameHash(storedHex: string, candidateHex: string): boolean {
  const stored = Buffer.from(storedHex, "hex");
  const candidate = Buffer.from(candidateHex, "hex");
  // timingSafeEqual throws on different lengths; a wrong length is simply not a match.
  return stored.length === candidate.length && timingSafeEqual(stored, candidate);
}

/**
 * Requires a valid `x-api-key`. Every refusal (missing, malformed, unknown, revoked) is the same
 * 401 with the same message, so a caller learns nothing about which keys exist.
 */
export function requireApiKey(deps: AuthDeps): RequestHandler {
  return async (req, res, next) => {
    try {
      const key = req.get("x-api-key");
      if (key === undefined || !API_KEY_PATTERN.test(key)) throw new UnauthorizedError();

      const hash = hashApiKey(key);
      const record = await deps.apiKeyRepo.findActiveByHash(hash);
      if (!record || !sameHash(record.keyHash, hash)) throw new UnauthorizedError();

      // Not awaited: knowing when a key was last used must never slow down or fail a deploy report.
      const log = deps.logger.child({ reqId: (res.locals as { requestId?: string }).requestId });
      deps.apiKeyRepo.touch(record.id, deps.clock.now()).catch((err: unknown) => {
        log.warn({ err, keyId: record.id }, "could not record API key use");
      });
      next();
    } catch (err) {
      next(err);
    }
  };
}
