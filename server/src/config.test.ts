import { describe, expect, it } from "vitest";
import { ConfigError, formatConfigError, parseConfig, parseMongoUrl } from "./config.js";

const MONGO_URL = "mongodb://localhost:27017/shipwatch";

function issuesFor(env: Record<string, string | undefined>): ConfigError["issues"] {
  try {
    parseConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) return err.issues;
    throw err;
  }
  throw new Error("expected parseConfig to reject this environment");
}

function variablesRejected(env: Record<string, string | undefined>): string[] {
  return issuesFor(env).map((issue) => issue.variable);
}

describe("parseConfig", () => {
  it("applies the documented defaults when only MONGO_URL is set", () => {
    expect(parseConfig({ MONGO_URL })).toEqual({
      port: 8080,
      mongoUrl: MONGO_URL,
      githubToken: undefined,
      envOrder: ["dev", "staging", "prod"],
      age: { warnDays: 3, staleDays: 7 },
      behind: { warn: 10, stale: 25 },
      rateLimitPerMin: 120,
      corsOrigin: undefined,
      logLevel: "info",
    });
  });

  it("reads every variable when all are set", () => {
    const config = parseConfig({
      PORT: "9000",
      MONGO_URL: "mongodb+srv://cluster.example.net/shipwatch",
      GITHUB_TOKEN: "token-value",
      ENV_ORDER: "dev,qa,prod",
      AGE_WARN_DAYS: "2",
      AGE_STALE_DAYS: "5",
      BEHIND_WARN: "4",
      BEHIND_STALE: "8",
      RATE_LIMIT_PER_MIN: "30",
      CORS_ORIGIN: "http://localhost:5173",
      LOG_LEVEL: "debug",
    });

    expect(config).toEqual({
      port: 9000,
      mongoUrl: "mongodb+srv://cluster.example.net/shipwatch",
      githubToken: "token-value",
      envOrder: ["dev", "qa", "prod"],
      age: { warnDays: 2, staleDays: 5 },
      behind: { warn: 4, stale: 8 },
      rateLimitPerMin: 30,
      corsOrigin: "http://localhost:5173",
      logLevel: "debug",
    });
  });

  it("treats empty strings as unset, as .env.example ships them", () => {
    const config = parseConfig({
      MONGO_URL,
      GITHUB_TOKEN: "",
      CORS_ORIGIN: "",
      PORT: "",
      ENV_ORDER: "",
    });

    expect(config.githubToken).toBeUndefined();
    expect(config.corsOrigin).toBeUndefined();
    expect(config.port).toBe(8080);
    expect(config.envOrder).toEqual(["dev", "staging", "prod"]);
  });

  it("trims spaces around ENV_ORDER entries", () => {
    const { envOrder } = parseConfig({ MONGO_URL, ENV_ORDER: " dev , prod " });

    expect(envOrder).toEqual(["dev", "prod"]);
  });

  it("ignores variables it does not know", () => {
    expect(() => parseConfig({ MONGO_URL, HOME: "/home/someone" })).not.toThrow();
  });

  it.each([
    { name: "MONGO_URL is missing", env: {}, variable: "MONGO_URL" },
    { name: "MONGO_URL is empty", env: { MONGO_URL: "" }, variable: "MONGO_URL" },
    {
      name: "MONGO_URL is not a mongodb URL",
      env: { MONGO_URL: "http://localhost" },
      variable: "MONGO_URL",
    },
    { name: "PORT is not a number", env: { MONGO_URL, PORT: "eighty" }, variable: "PORT" },
    { name: "PORT is zero", env: { MONGO_URL, PORT: "0" }, variable: "PORT" },
    { name: "PORT is above 65535", env: { MONGO_URL, PORT: "65536" }, variable: "PORT" },
    { name: "PORT is fractional", env: { MONGO_URL, PORT: "80.5" }, variable: "PORT" },
    {
      name: "AGE_WARN_DAYS is negative",
      env: { MONGO_URL, AGE_WARN_DAYS: "-1" },
      variable: "AGE_WARN_DAYS",
    },
    {
      name: "AGE_STALE_DAYS is zero",
      env: { MONGO_URL, AGE_STALE_DAYS: "0" },
      variable: "AGE_STALE_DAYS",
    },
    {
      name: "BEHIND_WARN is not a number",
      env: { MONGO_URL, BEHIND_WARN: "x" },
      variable: "BEHIND_WARN",
    },
    {
      name: "BEHIND_STALE is fractional",
      env: { MONGO_URL, BEHIND_STALE: "2.5" },
      variable: "BEHIND_STALE",
    },
    {
      name: "RATE_LIMIT_PER_MIN is zero",
      env: { MONGO_URL, RATE_LIMIT_PER_MIN: "0" },
      variable: "RATE_LIMIT_PER_MIN",
    },
    {
      name: "LOG_LEVEL is not a pino level",
      env: { MONGO_URL, LOG_LEVEL: "loud" },
      variable: "LOG_LEVEL",
    },
    {
      name: "ENV_ORDER has an empty entry",
      env: { MONGO_URL, ENV_ORDER: "dev,,prod" },
      variable: "ENV_ORDER",
    },
    {
      name: "ENV_ORDER has an invalid name",
      env: { MONGO_URL, ENV_ORDER: "dev,Prod" },
      variable: "ENV_ORDER",
    },
    {
      name: "ENV_ORDER repeats a name",
      env: { MONGO_URL, ENV_ORDER: "dev,prod,dev" },
      variable: "ENV_ORDER",
    },
  ])("rejects the environment when $name", ({ env, variable }) => {
    expect(variablesRejected(env)).toEqual([variable]);
  });

  it.each([
    { warn: "7", stale: "7" },
    { warn: "8", stale: "7" },
  ])("rejects AGE_WARN_DAYS=$warn when AGE_STALE_DAYS=$stale", ({ warn, stale }) => {
    const rejected = variablesRejected({ MONGO_URL, AGE_WARN_DAYS: warn, AGE_STALE_DAYS: stale });

    expect(rejected).toEqual(["AGE_WARN_DAYS"]);
  });

  it.each([
    { warn: "25", stale: "25" },
    { warn: "30", stale: "25" },
  ])("rejects BEHIND_WARN=$warn when BEHIND_STALE=$stale", ({ warn, stale }) => {
    const rejected = variablesRejected({ MONGO_URL, BEHIND_WARN: warn, BEHIND_STALE: stale });

    expect(rejected).toEqual(["BEHIND_WARN"]);
  });

  it("reports every invalid variable at once, not just the first", () => {
    const rejected = variablesRejected({ PORT: "x", LOG_LEVEL: "loud" });

    expect(rejected.sort()).toEqual(["LOG_LEVEL", "MONGO_URL", "PORT"]);
  });

  it("never echoes a rejected value, which may be a secret", () => {
    const secret = "http://admin:hunter2@db.internal";
    const issues = issuesFor({ MONGO_URL: secret, PORT: "s3cr3t-port" });

    const text = formatConfigError(issues);

    expect(text).not.toContain("hunter2");
    expect(text).not.toContain("s3cr3t-port");
  });
});

describe("formatConfigError", () => {
  it("names each invalid variable on its own line", () => {
    const text = formatConfigError([
      { variable: "MONGO_URL", message: "is required" },
      { variable: "PORT", message: "must be an integer from 1 to 65535" },
    ]);

    expect(text.split("\n")).toEqual([
      "Invalid configuration:",
      "  MONGO_URL: is required",
      "  PORT: must be an integer from 1 to 65535",
    ]);
  });
});

describe("ConfigError", () => {
  it("carries the formatted text as its message", () => {
    const issues = issuesFor({});
    expect(new ConfigError(issues).message).toBe(formatConfigError(issues));
  });
});

describe("parseMongoUrl", () => {
  it("returns MONGO_URL without needing the rest of the configuration", () => {
    expect(parseMongoUrl({ MONGO_URL })).toBe(MONGO_URL);
  });

  it("ignores other variables, valid or not", () => {
    expect(parseMongoUrl({ MONGO_URL, PORT: "not a port", LOG_LEVEL: "loud" })).toBe(MONGO_URL);
  });

  it.each([
    { name: "missing", env: {} },
    { name: "empty", env: { MONGO_URL: "" } },
    { name: "not a mongodb URL", env: { MONGO_URL: "http://localhost" } },
  ])("rejects a MONGO_URL that is $name, naming the variable only", ({ env }) => {
    expect(() => parseMongoUrl(env)).toThrow(ConfigError);
    expect(() => parseMongoUrl(env)).toThrow(/MONGO_URL/);
  });
});
