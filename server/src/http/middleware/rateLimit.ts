import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { AppError } from "../../errors.js";

/** Probes must keep answering when the limit is hit, or an orchestrator would restart a healthy app. */
const EXEMPT_PATHS = new Set(["/health", "/ready"]);

/**
 * Per-IP limit for everything it is mounted on (the API). The counter lives in this process, so
 * with several instances each keeps its own; see docs/02.
 */
export function apiRateLimit(perMinute: number): RequestHandler {
  return rateLimit({
    windowMs: 60_000,
    limit: perMinute,
    // Mounted on the API prefix, so the path here is relative to it.
    skip: (req) => EXEMPT_PATHS.has(req.path),
    standardHeaders: true,
    legacyHeaders: false,
    // Goes through the error handler so the body is the docs/03 shape.
    handler: (_req, _res, next) => {
      next(new AppError(429, "RATE_LIMITED", "Too many requests"));
    },
  });
}
