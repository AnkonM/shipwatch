import { API_PREFIX } from "@shipwatch/shared";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import type { Config } from "./config.js";
import { NotFoundError } from "./errors.js";
import { staticClient } from "./http/staticClient.js";
import { errorHandler } from "./http/middleware/error.js";
import { requireApiKey } from "./http/middleware/auth.js";
import { apiRateLimit, ingestFailureLimit } from "./http/middleware/rateLimit.js";
import { requestId } from "./http/middleware/requestId.js";
import { deploymentsRouter } from "./http/routes/deployments.js";
import { changesRouter } from "./http/routes/changes.js";
import { lookupRouter } from "./http/routes/lookup.js";
import { overviewRouter } from "./http/routes/overview.js";
import { servicesRouter } from "./http/routes/services.js";
import { healthRouter } from "./http/routes/health.js";
import type { Logger } from "./logger.js";
import { createChangesService } from "./services/changes.js";
import { createCompareService } from "./services/compare.js";
import type { MakeDeadline } from "./services/deadline.js";
import { createIngestService } from "./services/ingest.js";
import { createLookupService } from "./services/lookup.js";
import { createOverviewService } from "./services/overview.js";
import { createServiceDetailService } from "./services/serviceDetail.js";
import type {
  ApiKeyRepo,
  Clock,
  CompareCache,
  DeploymentsRepo,
  GitHubGateway,
} from "./services/ports.js";

/** Everything the app needs from outside. main.ts wires real ones; tests wire fakes. */
export interface AppDeps {
  deploymentsRepo: DeploymentsRepo;
  apiKeyRepo: ApiKeyRepo;
  /** Already limited to 4 calls at once (main.ts wraps it); the app never creates its own. */
  gateway: GitHubGateway;
  compareCache: CompareCache;
  clock: Clock;
  config: Config;
  logger: Logger;
  /** For tests: replaces the real 8-second timer of the overview. */
  overviewDeadline?: MakeDeadline;
  /** Folder with the built client. Unset or without an index.html (dev), nothing is served. */
  clientDir?: string;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        // helmet's defaults already limit scripts, styles and fetches to this origin. Only this
        // one is off: it would make browsers rewrite http://localhost asset URLs to https, which
        // breaks the plain-http compose setup.
        directives: { "upgrade-insecure-requests": null },
      },
    }),
  );

  app.use(requestId());
  app.use(
    pinoHttp({
      logger: deps.logger,
      genReqId: (_req, res) => (res.locals as { requestId: string }).requestId,
      // A flat `reqId` on every line (also on req.log) so one query finds a whole request.
      customProps: (_req, res) => ({ reqId: (res.locals as { requestId: string }).requestId }),
    }),
  );
  const compare = createCompareService({
    gateway: deps.gateway,
    cache: deps.compareCache,
    logger: deps.logger,
  });
  const reads = {
    deploymentsRepo: deps.deploymentsRepo,
    compare,
    clock: deps.clock,
    config: deps.config,
    logger: deps.logger,
    ...(deps.overviewDeadline && { deadline: deps.overviewDeadline }),
  };
  const overview = createOverviewService(reads);
  const detail = createServiceDetailService(reads);
  const lookup = createLookupService({ ...reads, gateway: deps.gateway });
  const changes = createChangesService(reads);

  app.use(API_PREFIX, apiRateLimit(deps.config.rateLimitPerMin));
  const auth = requireApiKey({
    apiKeyRepo: deps.apiKeyRepo,
    clock: deps.clock,
    logger: deps.logger,
  });
  app.post(`${API_PREFIX}/deployments`, ingestFailureLimit(deps.config.rateLimitPerMin, auth));
  app.use(API_PREFIX, healthRouter(deps.deploymentsRepo));
  app.use(API_PREFIX, overviewRouter({ overview, logger: deps.logger }));
  app.use(API_PREFIX, servicesRouter({ detail, logger: deps.logger }));
  app.use(API_PREFIX, lookupRouter({ lookup, logger: deps.logger }));
  app.use(API_PREFIX, changesRouter({ changes, logger: deps.logger }));
  app.use(
    API_PREFIX,
    deploymentsRouter({
      ingest: createIngestService(deps),
      auth,
    }),
  );

  app.use(API_PREFIX, () => {
    throw new NotFoundError("Route not found");
  });

  // After the API so a real route always wins; the client's own routes fall through to index.html.
  const client = deps.clientDir ? staticClient(deps.clientDir) : null;
  if (client) app.use(client);

  app.use(errorHandler(deps.logger));
  return app;
}
