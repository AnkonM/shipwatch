import type { DeploymentFact, DeploymentStatus } from "@shipwatch/shared";
import type { CompareResult, RawCommit } from "../domain/types.js";

// Interfaces services depend on; repositories and gateways implement them (docs/02 "Ports").
// Methods are added only when a use-case needs them, so this grows with M3's read paths.

/** The only way services learn the time, so tests can fix it (docs/02 "Dependency injection"). */
export interface Clock {
  now(): Date;
}

/** A deployment fact as ingest stores it. Facts are immutable once written (ADR-0002). */
export interface NewDeployment {
  service: string;
  repo: string;
  environment: string;
  sha: string;
  version?: string | undefined;
  status: DeploymentStatus;
  deployedAt: Date;
  receivedAt: Date;
  deployedBy?: string | undefined;
  idempotencyKey: string;
}

export interface InsertResult {
  id: string;
  /** True when a fact with the same idempotency key already existed; nothing was written. */
  duplicate: boolean;
}

export interface DeploymentsRepo {
  insert(fact: NewDeployment): Promise<InsertResult>;
  /** The repo pinned by the service's first event, or null for a service never seen. */
  repoForService(service: string): Promise<string | null>;
  /** Every service with the repo its first event named, by name. */
  listServices(): Promise<{ name: string; repo: string }[]>;
  /** Every environment name any event used. */
  environments(): Promise<string[]>;
  /** One service's events with `deployedAt` at or after `since`. Order is not promised. */
  recentByService(service: string, since: Date): Promise<DeploymentFact[]>;
  /** Every service's events with `deployedAt` from `since` to `until`, both included, each tagged with its service. */
  recentAll(since: Date, until: Date): Promise<(DeploymentFact & { service: string })[]>;
  /** One service's latest successful event per environment, whatever its age (ADR-0006). */
  latestSuccessByEnvironment(service: string): Promise<DeploymentFact[]>;
  /** Resolves when the database answers; rejects otherwise (readiness probe). */
  ping(): Promise<void>;
}

/** An ingest API key as stored: only its hash and a short prefix, never the key itself. */
export interface NewApiKey {
  label: string;
  /** First 8 characters of the key, `sw_` included, so an operator can tell keys apart. */
  prefix: string;
  /** SHA-256 hex of the key. */
  keyHash: string;
  createdAt: Date;
}

export interface ApiKeyRecord extends NewApiKey {
  id: string;
  lastUsedAt?: Date | undefined;
  revokedAt?: Date | undefined;
}

export interface ApiKeyRepo {
  create(key: NewApiKey): Promise<{ id: string }>;
  findActiveByHash(hash: string): Promise<ApiKeyRecord | null>;
  findActiveByPrefix(prefix: string): Promise<ApiKeyRecord[]>;
  /** Every key, revoked ones included, oldest first. */
  list(): Promise<ApiKeyRecord[]>;
  /** Null for an id no key has, including one that is not even shaped like an id. */
  findById(id: string): Promise<ApiKeyRecord | null>;
  touch(id: string, at: Date): Promise<void>;
  revoke(id: string, at: Date): Promise<void>;
}

/** A write hit the unique idempotency-key index: the same event was already stored. */
export class DuplicateError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("A deployment with this idempotency key already exists", options);
    this.name = "DuplicateError";
  }
}

/**
 * Compare results kept forever by (repo, base, head): commits are immutable, so an answer never
 * goes stale. Only successful lookups are stored (docs/02, ADR-0005).
 */
export interface CompareCache {
  get(repo: string, base: string, head: string): Promise<CompareResult | null>;
  put(repo: string, base: string, head: string, result: CompareResult): Promise<void>;
}

/** What GitHub tells us about a pull request. `headSha` is there for PRs that were never merged. */
export interface PullRequestInfo {
  number: number;
  title: string;
  state: "open" | "closed";
  merged: boolean;
  mergeCommitSha: string | null;
  headSha: string;
}

/** The only way services reach GitHub (docs/02 "Ports"). Every failure is a GitHubError. */
export interface GitHubGateway {
  /** compare(base, head): `base` and `head` must be full 40-character SHAs. */
  compare(repo: string, base: string, head: string): Promise<CompareResult>;
  getPullRequest(repo: string, number: number): Promise<PullRequestInfo>;
  /** A short (7 to 40 characters) or full SHA in, the full SHA out. */
  resolveSha(repo: string, ref: string): Promise<string>;
  /** The newest `limit` (1 to 100) commits of the default branch, newest first. Only the seed uses it. */
  listCommits(repo: string, limit: number): Promise<RawCommit[]>;
}

/**
 * Base of the GitHub failures. They live here, next to the port, so services can tell them apart
 * without importing the adapter. None carries a cause: a driver error can hold request headers,
 * and the token must never travel with an error.
 */
export class GitHubError extends Error {
  constructor(message = "GitHub request failed") {
    super(message);
    this.name = new.target.name;
  }
}

/** The repository, pull request or commit does not exist (or is not visible to us). */
export class GitHubNotFoundError extends GitHubError {
  constructor(message = "GitHub does not have that repository, pull request or commit") {
    super(message);
  }
}

/** GitHub refused because of its rate limit; trying again later may work. */
export class GitHubRateLimitError extends GitHubError {
  constructor(message = "GitHub rate limit reached") {
    super(message);
  }
}

/** GitHub could not answer: a server error, a timeout, a network failure or no access. */
export class GitHubUnavailableError extends GitHubError {
  constructor(message = "GitHub is not available") {
    super(message);
  }
}
