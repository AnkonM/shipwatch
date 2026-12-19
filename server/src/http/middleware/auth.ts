import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import type { Logger } from "../../logger.js";
import { API_KEY_PATTERN, hashApiKey, prefixOf } from "../../services/apiKeys.js";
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

/** A key used within this long ago is not rewritten, so a busy CI does not write on every call. */
const TOUCH_EVERY_MS = 60_000;

/** Shaped like the start of one of our keys, so its first 8 characters are ours to log. */
const KEY_PREFIX = /^sw_[A-Za-z0-9_-]{5}/;

/**
 * Requires a valid `x-api-key`. Every refusal (missing, malformed, unknown, revoked) is the same
 * 401 with the same message, so a caller learns nothing about which keys exist.
 */
export function requireApiKey(deps: AuthDeps): RequestHandler {
  return async (req, res, next) => {
    const key = req.get("x-api-key");
    const log = deps.logger.child({ reqId: (res.locals as { requestId?: string }).requestId });
    // Only the prefix is ever logged, and only for something shaped like our keys, so a wrong
    // credential pasted into this header is never echoed. The response stays the same 401.
    const refused = (): UnauthorizedError => {
      const keyPrefix = key !== undefined && KEY_PREFIX.test(key) ? prefixOf(key) : undefined;
      log.warn({ keyPrefix }, "API key refused");
      return new UnauthorizedError();
    };

    try {
      if (key === undefined || !API_KEY_PATTERN.test(key)) throw refused();

      const hash = hashApiKey(key);
      const record = await deps.apiKeyRepo.findActiveByHash(hash);
      if (!record || !sameHash(record.keyHash, hash)) throw refused();

      // Not awaited: knowing when a key was last used must never slow down or fail a deploy report.
      // Skipped when the stored time is recent, so `lastUsedAt` is accurate to about a minute.
      const now = deps.clock.now();
      const last = record.lastUsedAt;
      if (last === undefined || now.getTime() - last.getTime() >= TOUCH_EVERY_MS) {
        deps.apiKeyRepo.touch(record.id, now).catch((err: unknown) => {
          log.warn({ err, keyId: record.id }, "could not record API key use");
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
