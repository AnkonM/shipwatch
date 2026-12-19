// Domain types shared by server and client. Plain TypeScript until T2.1, when zod schemas
// replace them and these types are inferred from the schemas instead (ADR-0003).

export type Level = "ok" | "warn" | "stale" | "none";

export type DeploymentStatus = "success" | "failed";

export interface DeploymentFact {
  id: string;
  environment: string;
  sha: string;
  version?: string;
  status: DeploymentStatus;
  deployedAt: Date;
  deployedBy?: string;
}

export type TimelineKind = "deploy" | "redeploy" | "rollback" | "failed";

export interface TimelineEntry extends DeploymentFact {
  kind: TimelineKind;
}

export interface PendingCommit {
  sha: string;
  shortSha: string;
  title: string;
  author: string;
  date: string;
  url: string;
  prNumbers: number[];
}

/** Commits waiting between two adjacent environments (docs/03 `diff`). */
export type DiffSummary =
  | { state: "in_sync"; level: "ok" }
  | { state: "ahead"; aheadBy: number; level: "ok" | "warn" | "stale"; truncated: boolean }
  | { state: "target_ahead"; targetAheadBy: number; level: "warn" }
  | { state: "diverged"; aheadBy: number; targetAheadBy: number; level: "warn" }
  | { state: "unknown"; level: "none" }
  | { state: "unavailable"; level: "none" };

export type DiffState = DiffSummary["state"];
