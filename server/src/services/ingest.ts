import { createHash } from "node:crypto";
import type { DeploymentEvent, DeploymentStatus } from "@shipwatch/shared";
import { ConflictError, ValidationError } from "../errors.js";
import type { Clock, DeploymentsRepo, InsertResult } from "./ports.js";

/** A CI clock can run ahead of ours a little; more than this is a mistake worth rejecting. */
const MAX_FUTURE_MS = 5 * 60_000;

export interface IngestService {
  record(event: DeploymentEvent): Promise<InsertResult>;
}

/**
 * The key for an event that brought none. The same report always hashes the same, however its time
 * was written (`…00Z`, `…00.000Z` and `+01:00` forms of one instant all match). Status is part of
 * it, so a failed and a successful report for the same moment are two facts, not one. The repo is
 * not, because a service is pinned to one repo anyway.
 */
export function deriveIdempotencyKey(event: {
  service: string;
  environment: string;
  sha: string;
  status: DeploymentStatus;
  deployedAt: Date;
}): string {
  const text = [
    event.service,
    event.environment,
    event.sha,
    event.status,
    event.deployedAt.toISOString(),
  ];
  return createHash("sha256").update(text.join("|")).digest("hex");
}

export function createIngestService(deps: {
  deploymentsRepo: DeploymentsRepo;
  clock: Clock;
}): IngestService {
  const { deploymentsRepo, clock } = deps;

  return {
    // Never calls GitHub (AGENTS.md rule 3): a GitHub outage must not lose a deploy event.
    async record(event) {
      const receivedAt = clock.now();
      const deployedAt = event.deployedAt === undefined ? receivedAt : new Date(event.deployedAt);
      if (deployedAt.getTime() > receivedAt.getTime() + MAX_FUTURE_MS) {
        throw new ValidationError("Invalid request", [
          { path: "deployedAt", message: "must not be more than 5 minutes in the future" },
        ]);
      }

      // A service stays with the repository its first event named, whatever that event's status.
      // Checked before the duplicate lookup, as in the docs/02 flow.
      const pinned = await deploymentsRepo.repoForService(event.service);
      if (pinned !== null && pinned !== event.repo) {
        throw new ConflictError(
          `Service "${event.service}" belongs to ${pinned}, but this event names ${event.repo}`,
        );
      }

      return deploymentsRepo.insert({
        service: event.service,
        repo: event.repo,
        environment: event.environment,
        sha: event.sha,
        version: event.version,
        status: event.status,
        deployedAt,
        receivedAt,
        deployedBy: event.deployedBy,
        idempotencyKey: event.idempotencyKey ?? deriveIdempotencyKey({ ...event, deployedAt }),
      });
    },
  };
}
