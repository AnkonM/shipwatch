import { createApp } from "./app.js";
import { systemClock } from "./clock.js";
import { ConfigError, parseConfig, type Config } from "./config.js";
import { createLogger } from "./logger.js";
import { MongoApiKeyRepo } from "./repositories/apiKeys.js";
import { MongoCompareCache } from "./repositories/compareCache.js";
import { MongoDeploymentsRepo } from "./repositories/deployments.js";
import { connectWhenAvailable, createMongoConnection } from "./repositories/mongo.js";

function loadConfig(): Config {
  try {
    return parseConfig(process.env);
  } catch (err) {
    // Refuse to start: running with a half-understood configuration fails later and less clearly.
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
}

const config = loadConfig();
const logger = createLogger(config.logLevel);

const connection = createMongoConnection(config.mongoUrl);
// Without a listener, a failed connection would crash the process; the retry loop handles it.
connection.on("error", (err: unknown) => logger.error({ err }, "mongo connection error"));
const deploymentsRepo = new MongoDeploymentsRepo(connection);
const apiKeyRepo = new MongoApiKeyRepo(connection);
const compareCache = new MongoCompareCache(connection, systemClock);

const stopRetrying = new AbortController();
connectWhenAvailable({
  connection,
  url: config.mongoUrl,
  afterConnect: async () => {
    await deploymentsRepo.createIndexes();
    await apiKeyRepo.createIndexes();
    await compareCache.createIndexes();
  },
  onRetry: (err, ms) => logger.warn({ err }, `mongo not available yet, retrying in ${ms} ms`),
  signal: stopRetrying.signal,
})
  .then(() => logger.info("mongo connected, indexes ready"))
  .catch((err: unknown) => logger.fatal({ err }, "mongo connection loop failed"));

const app = createApp({ deploymentsRepo, apiKeyRepo, clock: systemClock, config, logger });
const server = app.listen(config.port, () => {
  logger.info(`shipwatch listening on port ${config.port}`);
});

// Docker sends SIGTERM on stop; close cleanly so in-flight requests finish.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    stopRetrying.abort();
    server.close(() => {
      void connection.close().finally(() => process.exit(0));
    });
  });
}
