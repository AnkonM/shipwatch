import type { z } from "zod";
import type {
  DeploymentEventSchema,
  DeploymentFactSchema,
  DeploymentStatusSchema,
  DiffSummarySchema,
  LevelSchema,
  PendingCommitSchema,
  TimelineEntrySchema,
  TimelineKindSchema,
} from "./schemas.js";

// Domain types inferred from the schemas, so there is one definition of each shape (ADR-0003).

export type Level = z.infer<typeof LevelSchema>;
export type DeploymentStatus = z.infer<typeof DeploymentStatusSchema>;
export type DeploymentFact = z.infer<typeof DeploymentFactSchema>;
/** A parsed POST /deployments body (sha lowercased, service and repo normalised). */
export type DeploymentEvent = z.infer<typeof DeploymentEventSchema>;
export type TimelineKind = z.infer<typeof TimelineKindSchema>;
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;
export type PendingCommit = z.infer<typeof PendingCommitSchema>;
/** Commits waiting between two adjacent environments (docs/03 `diff`). */
export type DiffSummary = z.infer<typeof DiffSummarySchema>;
export type DiffState = DiffSummary["state"];
