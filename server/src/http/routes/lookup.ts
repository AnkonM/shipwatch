import { LookupQuerySchema } from "@shipwatch/shared";
import { Router } from "express";
import type { Logger } from "../../logger.js";
import type { LookupService } from "../../services/lookup.js";
import { parseWith } from "../validate.js";

export function lookupRouter(deps: { lookup: LookupService; logger: Logger }): Router {
  const router = Router();

  // "Is my PR / commit live?" The only read that needs GitHub to answer at all, so it is the only
  // one that can answer 502.
  router.get("/lookup", async (req, res) => {
    const query = parseWith(LookupQuerySchema, req.query);
    const log = deps.logger.child({ reqId: (res.locals as { requestId?: string }).requestId });
    res.json(await deps.lookup.lookup(query, log));
  });

  return router;
}
