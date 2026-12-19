import { ConflictError } from "../errors.js";
import type { IngestService } from "../services/ingest.js";
import { GitHubError, GitHubNotFoundError, type GitHubGateway } from "../services/ports.js";
import { SeedError, planSeed } from "./plan.js";

/** Newest commits to read: enough for the story's deepest offset (28) with room to spare. */
const COMMITS_TO_READ = 40;

export interface SeedSummary {
  repo: string;
  events: number;
  created: number;
  duplicates: number;
  services: number;
}

/**
 * Reads a repo's newest commits from GitHub and records the planned events through the same ingest
 * service real traffic uses, so they are validated and de-duplicated the same way. Every event has
 * an explicit idempotency key, so a second run finds them all already there and changes nothing.
 */
export async function runSeed(input: {
  repo: string;
  gateway: GitHubGateway;
  ingest: IngestService;
  anchor: Date;
}): Promise<SeedSummary> {
  const { repo, gateway, ingest, anchor } = input;
  let commits;
  try {
    commits = await gateway.listCommits(repo, COMMITS_TO_READ);
  } catch (err) {
    if (err instanceof GitHubNotFoundError) {
      throw new SeedError(`GitHub does not have ${repo}, or it is private. Check owner/name.`);
    }
    if (err instanceof GitHubError) {
      throw new SeedError(
        `GitHub could not be reached or refused the request (${err.message}). ` +
          "Set GITHUB_TOKEN to raise the rate limit, or try again later.",
      );
    }
    throw err;
  }

  const events = planSeed(commits, repo, anchor);
  let created = 0;
  let duplicates = 0;
  // One at a time and in the order they happened, so a failure stops at a clear point.
  for (const event of events) {
    const result = await ingest.record(event).catch((err: unknown) => {
      // A service is pinned to the repo of its first event, so a database that already has api, web
      // or worker under another repo cannot take the seed.
      if (err instanceof ConflictError) {
        throw new SeedError(`${err.message}. Seed an empty database, or give a different --repo.`);
      }
      throw err;
    });
    if (result.duplicate) duplicates += 1;
    else created += 1;
  }
  return {
    repo,
    events: events.length,
    created,
    duplicates,
    services: new Set(events.map((e) => e.service)).size,
  };
}
