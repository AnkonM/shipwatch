import type {
  CellSchema,
  ChangesResponseSchema,
  DiffSummarySchema,
  LevelSchema,
  LookupResponseSchema,
  PendingCommitSchema,
  TimelineKindSchema,
  OverviewResponseSchema,
  ServiceDetailResponseSchema,
  TimelineResponseSchema,
} from "@shipwatch/shared";

// Types come from the shared zod schemas, never written out again, so the client cannot drift
// from the contract. `parse` returns the schema's output type.
type Infer<S extends { parse(data: unknown): unknown }> = ReturnType<S["parse"]>;

export type Level = Infer<typeof LevelSchema>;
export type TimelineKind = Infer<typeof TimelineKindSchema>;
export type Cell = Infer<typeof CellSchema>;
export type DiffSummary = Infer<typeof DiffSummarySchema>;
export type Overview = Infer<typeof OverviewResponseSchema>;
export type OverviewService = Overview["services"][number];
export type ServiceDetail = Infer<typeof ServiceDetailResponseSchema>;
export type Timeline = Infer<typeof TimelineResponseSchema>;
export type TimelineEntry = Timeline["entries"][number];
export type Lookup = Infer<typeof LookupResponseSchema>;
export type Changes = Infer<typeof ChangesResponseSchema>;
export type Suspect = Changes["suspects"][number];
export type PendingCommit = Infer<typeof PendingCommitSchema>;
