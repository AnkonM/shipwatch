import { ChangesQuerySchema } from "@shipwatch/shared";
import { Router } from "express";
import type { Logger } from "../../logger.js";
import type { ChangesService } from "../../services/changes.js";
import { parseWith } from "../validate.js";

export function changesRouter(deps: { changes: ChangesService; logger: Logger }): Router {
  const router = Router();

  // "What changed just before the incident?" A ranked guess, not a root cause (docs/04 §6).
  router.get("/changes", async (req, res) => {
    const query = parseWith(ChangesQuerySchema, req.query);
    const log = deps.logger.child({ reqId: (res.locals as { requestId?: string }).requestId });
    res.json(await deps.changes.changes({ ...query, at: new Date(query.at) }, log));
  });

  return router;
}
