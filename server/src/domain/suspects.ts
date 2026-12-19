import type { TimelineEntry } from "@shipwatch/shared";

/** A timeline entry from any service, with the sha it replaced in its environment. */
export type SuspectCandidate = TimelineEntry & { service: string; previousSha: string | null };

export type SuspectKind = "deploy" | "rollback" | "redeploy";

export interface SuspectConfig {
  halfLifeMinutes: number;
  weights: Readonly<Record<SuspectKind, number>>;
  serviceBoost: number;
  limit: number;
}

export interface SuspectQuery {
  at: Date;
  windowMinutes: number;
  environment: string;
  /** Boosts this service; does not filter others out. */
  service?: string;
}

export interface RankedSuspect {
  rank: number;
  /** Rounded to 3 decimals. */
  score: number;
  service: string;
  environment: string;
  sha: string;
  version?: string;
  kind: SuspectKind;
  deployedAt: Date;
  deployedBy?: string;
  /** Whole minutes between the deploy and `at`. */
  minutesBefore: number;
  previousSha: string | null;
}

/**
 * Scoring constants (docs/04 §6). A heuristic, not root-cause analysis: recent changes score
 * higher (half-life decay), new code outranks a rollback, and a redeploy of the same sha rarely
 * causes an incident.
 */
export const DEFAULTS: Readonly<SuspectConfig> = Object.freeze({
  halfLifeMinutes: 60,
  weights: Object.freeze({ deploy: 1.0, rollback: 0.7, redeploy: 0.2 }),
  serviceBoost: 1.5,
  limit: 10,
});

const MINUTE_MS = 60_000;

function isSuspectKind(kind: string): kind is SuspectKind {
  return kind === "deploy" || kind === "rollback" || kind === "redeploy";
}

/** Ranks deploys in `environment` within `windowMinutes` before `at` (both ends inclusive). */
export function rankSuspects(
  candidates: readonly SuspectCandidate[],
  query: SuspectQuery,
  cfg: Readonly<SuspectConfig> = DEFAULTS,
): RankedSuspect[] {
  const atMs = query.at.getTime();
  const windowStartMs = atMs - query.windowMinutes * MINUTE_MS;

  const scored = candidates.flatMap((c) => {
    const deployedMs = c.deployedAt.getTime();
    if (
      c.status !== "success" ||
      !isSuspectKind(c.kind) ||
      c.environment !== query.environment ||
      deployedMs < windowStartMs ||
      deployedMs > atMs
    ) {
      return [];
    }
    const minutesBefore = (atMs - deployedMs) / MINUTE_MS;
    const boost = query.service !== undefined && c.service === query.service ? cfg.serviceBoost : 1;
    const score = cfg.weights[c.kind] * 0.5 ** (minutesBefore / cfg.halfLifeMinutes) * boost;
    return [{ candidate: c, kind: c.kind, score, minutesBefore }];
  });

  // Sort on the raw score so rounding never creates artificial ties.
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.candidate.deployedAt.getTime() - a.candidate.deployedAt.getTime() ||
      compareStrings(a.candidate.service, b.candidate.service),
  );

  return scored.slice(0, cfg.limit).map(({ candidate: c, kind, score, minutesBefore }, i) => ({
    rank: i + 1,
    score: Math.round(score * 1000) / 1000,
    service: c.service,
    environment: c.environment,
    sha: c.sha,
    version: c.version,
    kind,
    deployedAt: c.deployedAt,
    deployedBy: c.deployedBy,
    minutesBefore: Math.round(minutesBefore),
    previousSha: c.previousSha,
  }));
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
