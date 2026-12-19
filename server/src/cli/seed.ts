import { parseArgs } from "node:util";
import { systemClock } from "../clock.js";
import { createGitHubGateway } from "../gateways/github.js";
import { MongoDeploymentsRepo } from "../repositories/deployments.js";
import { describeTarget, parseSeedArgs, requireConfirmation } from "../seed/args.js";
import { SeedError } from "../seed/plan.js";
import { runSeed } from "../seed/run.js";
import { createIngestService } from "../services/ingest.js";
import { isEntryPoint, runMongoCli } from "./run.js";

function usage(message: string): void {
  process.stderr.write(
    `${message}\nUsage: npm run seed -- --yes [--repo owner/name] [--now 2026-12-18T12:00:00Z]\n`,
  );
  process.exitCode = 1;
}

if (isEntryPoint(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: {
        repo: { type: "string" },
        now: { type: "string" },
        yes: { type: "boolean", default: false },
      },
      strict: true,
    });
    const { repo, anchor } = parseSeedArgs(values, systemClock.now());
    await runMongoCli(async (connection) => {
      // Before anything is read or written: say where this would go and wait for --yes.
      const target = describeTarget({
        host: connection.host,
        port: connection.port || undefined,
        name: connection.name,
      });
      requireConfirmation(target, values.yes);
      const deploymentsRepo = new MongoDeploymentsRepo(connection);
      await deploymentsRepo.createIndexes();
      // The token is optional; without one GitHub allows 60 requests an hour, plenty for one run.
      const token = process.env.GITHUB_TOKEN?.trim() || undefined;
      const summary = await runSeed({
        repo,
        gateway: createGitHubGateway({ token }),
        ingest: createIngestService({ deploymentsRepo, clock: systemClock }),
        anchor,
      });
      process.stdout.write(
        `Seeded ${summary.repo} into ${target}: ${summary.events} events for ${summary.services} services ` +
          `(${summary.created} new, ${summary.duplicates} already there).\n` +
          "Look at it: curl localhost:8080/api/v1/overview\n",
      );
    });
  } catch (err) {
    if (err instanceof SeedError) usage(err.message);
    else usage(err instanceof Error ? err.message : "Invalid arguments.");
  }
}
