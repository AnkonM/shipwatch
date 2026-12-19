import { RepoSchema } from "@shipwatch/shared";
import { z } from "zod";
import { SeedError } from "./plan.js";

/** This project's own public repository: real SHAs and real "Merge pull request #N" messages. */
export const DEFAULT_SEED_REPO = "ankonm/shipwatch";

const HOUR_MS = 3_600_000;
const InstantSchema = z.iso.datetime({ offset: true });

/**
 * The seed's two choices. The anchor (the moment "now" in the story) defaults to the start of the
 * current hour, so repeated runs in the same hour make identical events; `--now` pins it exactly.
 * An anchor in the future is refused because ingest would reject the events.
 */
export function parseSeedArgs(
  values: { repo?: string | undefined; now?: string | undefined },
  now: Date,
): { repo: string; anchor: Date } {
  const repo = RepoSchema.safeParse(values.repo ?? DEFAULT_SEED_REPO);
  if (!repo.success) {
    throw new SeedError("--repo must look like owner/name, for example ankonm/shipwatch.");
  }
  if (values.now === undefined) {
    return { repo: repo.data, anchor: new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS) };
  }
  if (!InstantSchema.safeParse(values.now).success) {
    throw new SeedError("--now must be a date and time such as 2026-12-18T12:00:00Z.");
  }
  const anchor = new Date(values.now);
  if (anchor.getTime() > now.getTime()) throw new SeedError("--now cannot be in the future.");
  return { repo: repo.data, anchor };
}
