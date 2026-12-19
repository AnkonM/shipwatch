import { aConfig, T0 } from "./builders.js";
import { FakeApiKeyRepo } from "./fakes/apiKeyRepo.js";
import { InMemoryCompareCache } from "./fakes/compareCache.js";
import { FakeGitHub } from "./fakes/githubGateway.js";
import { FakeDeploymentsRepo } from "./fakes/deploymentsRepo.js";
import { FixedClock } from "./fakes/clock.js";
import { createApp, type AppDeps } from "../src/app.js";
import { createLogger } from "../src/logger.js";
import { issueApiKey } from "../src/services/apiKeys.js";

/** The app wired with fakes and a logger that writes to memory, so tests can read the log. */
export function buildTestApp(overrides: Partial<AppDeps> = {}) {
  const lines: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  const deploymentsRepo = new FakeDeploymentsRepo();
  const apiKeyRepo = new FakeApiKeyRepo();
  const github = new FakeGitHub();
  const compareCache = new InMemoryCompareCache();
  const deps: AppDeps = {
    deploymentsRepo,
    apiKeyRepo,
    gateway: github,
    compareCache,
    clock: new FixedClock(T0),
    config: aConfig(),
    logger,
    ...overrides,
  };
  return {
    app: createApp(deps),
    deps,
    deploymentsRepo,
    apiKeyRepo,
    github,
    compareCache,
    /** Issues a working ingest key and returns it. */
    issueKey: async () => (await issueApiKey(apiKeyRepo, deps.clock, "test")).key,
    /** Every log line written so far, parsed. */
    logEntries: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>),
    /** The raw log text, for "this string appears nowhere" checks. */
    logText: () => lines.join(""),
  };
}
