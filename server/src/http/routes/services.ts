import { ServiceNameSchema, TimelineQuerySchema } from "@shipwatch/shared";
import { Router } from "express";
import { z } from "zod";
import type { Logger } from "../../logger.js";
import type { ServiceDetailService } from "../../services/serviceDetail.js";
import { decodeCursor, encodeCursor } from "../cursor.js";
import { parseWith } from "../validate.js";

const ParamsSchema = z.object({ name: ServiceNameSchema });

export function servicesRouter(deps: { detail: ServiceDetailService; logger: Logger }): Router {
  const router = Router();

  router.get("/services/:name", async (req, res) => {
    const { name } = parseWith(ParamsSchema, req.params);
    const log = deps.logger.child({ reqId: (res.locals as { requestId?: string }).requestId });
    res.json(await deps.detail.get(name, log));
  });

  router.get("/services/:name/timeline", async (req, res) => {
    const { name } = parseWith(ParamsSchema, req.params);
    const query = parseWith(TimelineQuerySchema, req.query);
    const page = await deps.detail.timeline(name, {
      environment: query.environment,
      limit: query.limit,
      before: query.before === undefined ? null : decodeCursor(query.before),
    });
    res.json({ entries: page.entries, nextBefore: page.next && encodeCursor(page.next) });
  });

  return router;
}
