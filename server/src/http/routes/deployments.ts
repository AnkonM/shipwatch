import { DeploymentEventSchema, IngestResponseSchema } from "@shipwatch/shared";
import { Router, type RequestHandler } from "express";
import type { IngestService } from "../../services/ingest.js";
import { parseWith } from "../validate.js";

export function deploymentsRouter(deps: { ingest: IngestService; auth: RequestHandler }): Router {
  const router = Router();

  // Order matters: authenticate first, so an unauthenticated caller learns nothing from validation.
  router.post("/deployments", deps.auth, async (req, res) => {
    const event = parseWith(DeploymentEventSchema, req.body);
    const result = await deps.ingest.record(event);
    // 201 for a new fact, 200 when the idempotency key was already stored (docs/03).
    res.status(result.duplicate ? 200 : 201).json(IngestResponseSchema.parse(result));
  });

  return router;
}
