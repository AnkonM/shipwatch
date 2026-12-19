import { existsSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import type { Connection } from "mongoose";
import { systemClock } from "../clock.js";
import { ConfigError, parseMongoUrl } from "../config.js";
import { MongoApiKeyRepo } from "../repositories/apiKeys.js";
import { createMongoConnection } from "../repositories/mongo.js";
import { SeedError } from "../seed/plan.js";
import { ApiKeyError } from "../services/apiKeys.js";
import type { ApiKeyRepo, Clock } from "../services/ports.js";

export interface CliDeps {
  repo: ApiKeyRepo;
  clock: Clock;
  out: { write(text: string): unknown };
}

/** True when this file is the one being run (not imported by a test or another module). */
export function isEntryPoint(moduleUrl: string): boolean {
  const entry = process.argv[1];
  return entry !== undefined && pathToFileURL(realpathSync(entry)).href === moduleUrl;
}

/**
 * Reads a `.env` file if there is one and says nothing if there is not. Node's own
 * `--env-file-if-exists` prints ".env not found" on every launch, which looks like an error.
 * Variables already set in the environment win, as with `--env-file`.
 */
export function loadEnvFileIfPresent(path = ".env"): void {
  if (existsSync(path)) process.loadEnvFile(path);
}

/**
 * Connects using MONGO_URL alone, runs one command and sets the exit code. Messages shown are
 * only those meant for people (a bad setting, a bad argument); anything else is reported by its
 * type, because a driver message could contain connection details.
 */
export async function runMongoCli(task: (connection: Connection) => Promise<void>): Promise<void> {
  let close: (() => Promise<unknown>) | undefined;
  try {
    loadEnvFileIfPresent();
    const connection = createMongoConnection(parseMongoUrl(process.env));
    close = () => connection.close();
    // Failures surface through the awaited promise below; without a listener they would crash.
    connection.on("error", () => undefined);
    await connection.asPromise();
    await task(connection);
  } catch (err) {
    const known =
      err instanceof ApiKeyError || err instanceof ConfigError || err instanceof SeedError;
    const name = err instanceof Error ? err.name : "unknown error";
    process.stderr.write(
      known
        ? `${err.message}\n`
        : `Failed (${name}). Check that MONGO_URL is correct and Mongo is reachable.\n`,
    );
    process.exitCode = 1;
  } finally {
    await close?.();
  }
}

/** The key commands: the same, with the API key repository ready. */
export async function runCli(task: (deps: CliDeps) => Promise<void>): Promise<void> {
  await runMongoCli(async (connection) => {
    const repo = new MongoApiKeyRepo(connection);
    await repo.createIndexes();
    await task({ repo, clock: systemClock, out: process.stdout });
  });
}
