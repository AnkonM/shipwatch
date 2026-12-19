import { DeploymentEventSchema, IngestResponseSchema } from "@shipwatch/shared";
import express, { Router, type RequestHandler } from "express";
import type { IngestService } from "../../services/ingest.js";
import { parseWith } from "../validate.js";

export function deploymentsRouter(deps: { ingest: IngestService; auth: RequestHandler }): Router {
  const router = Router();

  // Order matters: authenticate before the body is read, so a caller without a key gets 401 for
  // any body and cannot make the server buffer or judge it. docs/05: over 100 kB is 413.
  router.post("/deployments", deps.auth, express.json({ limit: "100kb" }), async (req, res) => {
    const event = parseWith(DeploymentEventSchema, req.body);
    const result = await deps.ingest.record(event);
    // 201 for a new fact, 200 when the idempotency key was already stored (docs/03).
    res.status(result.duplicate ? 200 : 201).json(IngestResponseSchema.parse(result));
  });

  return router;
}
