import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { AppError } from "../../errors.js";

/** Probes must keep answering when the limit is hit, or an orchestrator would restart a healthy app. */
const EXEMPT_PATHS = new Set(["/health", "/ready"]);

/**
 * Deploy ingest is exempt: CI runners often share one address, and a 429 that outlasts the
 * script's retries would lose a deploy event (AGENTS.md rule 3). It stays behind the API key.
 */
const isIngest = (method: string, path: string) => method === "POST" && path === "/deployments";

/**
 * Per-IP limit for everything it is mounted on (the API). The counter lives in this process, so
 * with several instances each keeps its own; see docs/02.
 */
export function apiRateLimit(perMinute: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    // Mounted on the API prefix, so the path here is relative to it.
    skip: (req) => EXEMPT_PATHS.has(req.path) || isIngest(req.method, req.path),
    standardHeaders: true,
    legacyHeaders: false,
    // Goes through the error handler so the body is the docs/03 shape.
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many requests"));
    },
  });
}

/**
 * Ingest is exempt from the general limit, so refused attempts (wrong key, bad body) need their
 * own: this one counts only failed requests, so a successful deploy is never throttled and key
 * guessing and floods of bad bodies are.
 *
 * Runners often share an address, so an address over its budget must not lock out a caller that
 * holds a valid key: past the budget the request is still let through if `auth` accepts it, and
 * only the ones that would be refused get the 429.
 */
export function ingestFailureLimit(perMinute: number, auth: RequestHandler): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) => {
      void auth(req, res, (authError?: unknown) => {
        next(authError ? new AppError(429, "RATE_LIMITED", "Too many requests") : undefined);
      });
    },
  });
}
