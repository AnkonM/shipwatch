import { Router } from "express";
import type { Logger } from "../../logger.js";
import type { OverviewService } from "../../services/overview.js";

export function overviewRouter(deps: { overview: OverviewService; logger: Logger }): Router {
  const router = Router();

  // Reads need no key in v1 (ADR-0004). A GitHub failure never reaches here as an error: the
  // service turns it into `unavailable` for the affected pair.
  router.get("/overview", async (_req, res) => {
    const log = deps.logger.child({ reqId: (res.locals as { requestId?: string }).requestId });
    res.json(await deps.overview.build(log));
  });

  return router;
}
