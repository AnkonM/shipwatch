import type { DeploymentFact } from "@shipwatch/shared";
import { parseConfig, type Config } from "../src/config.js";
import type { CompareResult, RawCommit } from "../src/domain/types.js";
import type { NewDeployment } from "../src/services/ports.js";

/** Fixed reference instant for tests; time is always injected, never read from the clock. */
export const T0 = new Date("2026-12-18T09:00:00.000Z");

/** `T0` shifted by whole minutes (negative = earlier). */
export function minutesAfterT0(minutes: number): Date {
  return new Date(T0.getTime() + minutes * 60_000);
}

/** A 40-hex sha built from a short label, so tests can say `sha("a")` and stay readable. */
export function sha(label: string): string {
  const hex = Array.from(label, (ch) => ch.charCodeAt(0).toString(16)).join("");
  return hex.padEnd(40, "0").slice(0, 40);
}

export function aFact(overrides: Partial<DeploymentFact> = {}): DeploymentFact {
  return {
    id: "fact-1",
    environment: "staging",
    sha: sha("a"),
    status: "success",
    deployedAt: T0,
    ...overrides,
  };
}

export function aCommit(overrides: Partial<RawCommit> = {}): RawCommit {
  const commitSha = overrides.sha ?? sha("c1");
  return {
    sha: commitSha,
    message: "feat: add a thing (#1)",
    author: "ankon",
    date: "2026-12-18T08:00:00Z",
    url: `https://github.com/acme/shop-api/commit/${commitSha}`,
    ...overrides,
  };
}

export function aCompare(overrides: Partial<CompareResult> = {}): CompareResult {
  const commits = overrides.commits ?? [aCommit()];
  return {
    status: "ahead",
    aheadBy: commits.length,
    behindBy: 0,
    totalCommits: commits.length,
    commits,
    ...overrides,
  };
}

/** A valid configuration with the documented defaults; override env entries to vary it. */
export function aConfig(env: Record<string, string> = {}): Config {
  return parseConfig({ MONGO_URL: "mongodb://localhost:27017/shipwatch_test", ...env });
}

let deploymentCounter = 0;

/** A stored deployment row with a unique idempotency key, so tests only state what matters. */
export function aDeployment(overrides: Partial<NewDeployment> = {}): NewDeployment {
  deploymentCounter += 1;
  const deployedAt = overrides.deployedAt ?? T0;
  return {
    service: "api",
    repo: "acme/shop-api",
    environment: "staging",
    sha: sha("a"),
    status: "success",
    deployedAt,
    receivedAt: deployedAt,
    idempotencyKey: `test-${deploymentCounter}`,
    ...overrides,
  };
}

/** `T0` shifted by whole days. */
export function daysAfterT0(days: number): Date {
  return new Date(T0.getTime() + days * 86_400_000);
}
