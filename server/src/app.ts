import { API_PREFIX } from "@shipwatch/shared";
import express, { type Express } from "express";
import { pinoHttp } from "pino-http";
import type { Config } from "./config.js";
import { NotFoundError } from "./http/errors.js";
import { errorHandler } from "./http/middleware/error.js";
import { requireApiKey } from "./http/middleware/auth.js";
import { requestId } from "./http/middleware/requestId.js";
import { deploymentsRouter } from "./http/routes/deployments.js";
import { healthRouter } from "./http/routes/health.js";
import type { Logger } from "./logger.js";
import { createIngestService } from "./services/ingest.js";
import type { ApiKeyRepo, Clock, DeploymentsRepo } from "./services/ports.js";

/** Everything the app needs from outside. main.ts wires real ones; tests wire fakes. */
export interface AppDeps {
  deploymentsRepo: DeploymentsRepo;
  apiKeyRepo: ApiKeyRepo;
  clock: Clock;
  config: Config;
  logger: Logger;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");

  app.use(requestId());
  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: (_req, res) => (res.locals as { requestId: string }).requestId,
      // A flat `reqId` on every line (also on req.log) so one query finds a whole request.
      customProps: (_req, res) => ({ reqId: (res.locals as { requestId: string }).requestId }),
    }),
  );
  // docs/05: a body over 100 kB is answered with 413 (the error handler maps it).
  app.use(express.json({ limit: "100kb" }));

  app.use(API_PREFIX, healthRouter(deps.deploymentsRepo));
  app.use(
    API_PREFIX,
    deploymentsRouter({
      ingest: createIngestService(deps),
      auth: requireApiKey({
        apiKeyRepo: deps.apiKeyRepo,
        clock: deps.clock,
        logger: deps.logger,
      }),
    }),
  );

  app.use(API_PREFIX, () => {
    throw new NotFoundError("Route not found");
  });

  app.use(errorHandler(deps.logger));
  return app;
}
