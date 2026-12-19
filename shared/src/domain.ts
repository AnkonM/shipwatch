import type { z } from "zod";
import type {
  CellSchema,
  ChangesResponseSchema,
  DeploymentEventSchema,
  DeploymentFactSchema,
  DeploymentStatusSchema,
  DiffSummarySchema,
  LevelSchema,
  LookupResponseSchema,
  OverviewResponseSchema,
  PendingCommitSchema,
  ServiceDetailResponseSchema,
  TimelineEntrySchema,
  TimelineKindSchema,
  TimelineResponseSchema,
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
export type Cell = z.infer<typeof CellSchema>;
export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;
export type ServiceDetailResponse = z.infer<typeof ServiceDetailResponseSchema>;
export type TimelineResponse = z.infer<typeof TimelineResponseSchema>;
export type LookupResponse = z.infer<typeof LookupResponseSchema>;
export type ChangesResponse = z.infer<typeof ChangesResponseSchema>;
