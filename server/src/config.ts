import { EnvironmentNameSchema } from "@shipwatch/shared";
import { z } from "zod";

export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  port: number;
  mongoUrl: string;
  githubToken: string | undefined;
  envOrder: string[];
  age: { warnDays: number; staleDays: number };
  behind: { warn: number; stale: number };
  rateLimitPerMin: number;
  corsOrigin: string | undefined;
  logLevel: LogLevel;
}

export interface ConfigIssue {
  variable: string;
  message: string;
}

/** Thrown by parseConfig; the message is ready to print and never contains a rejected value. */
export class ConfigError extends Error {
  constructor(readonly issues: ConfigIssue[]) {
    super(formatConfigError(issues));
    this.name = "ConfigError";
  }
}

// .env.example ships `GITHUB_TOKEN=` and `CORS_ORIGIN=`; an empty value means "use the default".
const unsetIfEmpty = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

// Every message is fixed text: a rejected value may be a secret (a MONGO_URL with a password).
function integer(fallback: number, min: number, max: number, message: string) {
  const whole = z.coerce.number(message).int(message);
  const bounded = whole.min(min, message).max(max, message);
  return z.preprocess(unsetIfEmpty, bounded.default(fallback));
}

const positiveInteger = (fallback: number) =>
  integer(fallback, 1, Number.MAX_SAFE_INTEGER, "must be a positive integer");

const optionalString = z.preprocess(unsetIfEmpty, z.string().optional());

const MONGO_URL_PREFIX = /^mongodb(\+srv)?:\/\//;
const MONGO_URL_MESSAGE = "must start with mongodb:// or mongodb+srv://";
const mongoUrl = z.string("is required").regex(MONGO_URL_PREFIX, MONGO_URL_MESSAGE);

const splitList = (list: string) => list.split(",").map((name) => name.trim());
const hasNoRepeats = (names: string[]) => new Set(names).size === names.length;
const REPEAT_MESSAGE = "must not list an environment twice";
const environmentList = z.array(EnvironmentNameSchema).refine(hasNoRepeats, REPEAT_MESSAGE);
const envOrder = z
  .preprocess(unsetIfEmpty, z.string().default("dev,staging,prod"))
  .transform(splitList)
  .pipe(environmentList);

const LOG_LEVEL_MESSAGE = `must be one of ${LOG_LEVELS.join(", ")}`;
const logLevel = z.enum(LOG_LEVELS, LOG_LEVEL_MESSAGE).default("info");

const EnvSchema = z.object({
  PORT: integer(8080, 1, 65_535, "must be an integer from 1 to 65535"),
  MONGO_URL: z.preprocess(unsetIfEmpty, mongoUrl),
  GITHUB_TOKEN: optionalString,
  ENV_ORDER: envOrder,
  AGE_WARN_DAYS: positiveInteger(3),
  AGE_STALE_DAYS: positiveInteger(7),
  BEHIND_WARN: positiveInteger(10),
  BEHIND_STALE: positiveInteger(25),
  RATE_LIMIT_PER_MIN: positiveInteger(120),
  CORS_ORIGIN: optionalString,
  LOG_LEVEL: z.preprocess(unsetIfEmpty, logLevel),
});

/**
 * Just MONGO_URL, for the key CLI, which needs no other setting and should not fail because an
 * unrelated variable is wrong.
 */
export function parseMongoUrl(env: Record<string, string | undefined>): string {
  const result = z.object({ MONGO_URL: z.preprocess(unsetIfEmpty, mongoUrl) }).safeParse(env);
  if (!result.success) throw new ConfigError(result.error.issues.map(toConfigIssue));
  return result.data.MONGO_URL;
}

export function parseConfig(env: Record<string, string | undefined>): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(result.error.issues.map(toConfigIssue));
  }
  const e = result.data;

  // Checked only once each value is valid on its own, so a bad AGE_STALE_DAYS is not also
  // blamed on AGE_WARN_DAYS. Equal thresholds would make "warn" unreachable: almost surely a typo.
  const crossIssues: ConfigIssue[] = [];
  if (e.AGE_WARN_DAYS >= e.AGE_STALE_DAYS) {
    crossIssues.push({ variable: "AGE_WARN_DAYS", message: "must be less than AGE_STALE_DAYS" });
  }
  if (e.BEHIND_WARN >= e.BEHIND_STALE) {
    crossIssues.push({ variable: "BEHIND_WARN", message: "must be less than BEHIND_STALE" });
  }
  if (crossIssues.length > 0) throw new ConfigError(crossIssues);

  return {
    port: e.PORT,
    mongoUrl: e.MONGO_URL,
    githubToken: e.GITHUB_TOKEN,
    envOrder: e.ENV_ORDER,
    age: { warnDays: e.AGE_WARN_DAYS, staleDays: e.AGE_STALE_DAYS },
    behind: { warn: e.BEHIND_WARN, stale: e.BEHIND_STALE },
    rateLimitPerMin: e.RATE_LIMIT_PER_MIN,
    corsOrigin: e.CORS_ORIGIN,
    logLevel: e.LOG_LEVEL,
  };
}

function toConfigIssue(issue: z.core.$ZodIssue): ConfigIssue {
  const [variable, entry] = issue.path;
  if (typeof entry === "number") {
    return { variable: String(variable), message: `entry ${entry + 1} ${issue.message}` };
  }
  return { variable: String(variable), message: issue.message };
}

export function formatConfigError(issues: readonly ConfigIssue[]): string {
  return [
    "Invalid configuration:",
    ...issues.map(({ variable, message }) => `  ${variable}: ${message}`),
  ].join("\n");
}
