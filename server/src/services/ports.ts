import type { DeploymentStatus } from "@shipwatch/shared";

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
  /** Resolves when the database answers; rejects otherwise (readiness probe). */
  ping(): Promise<void>;
}

/** A write hit the unique idempotency-key index: the same event was already stored. */
export class DuplicateError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("A deployment with this idempotency key already exists", options);
    this.name = "DuplicateError";
  }
}
