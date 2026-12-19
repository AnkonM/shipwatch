import type { Cell, DiffSummary, Overview, OverviewService } from "../api/types.js";

export const GENERATED_AT = "2026-12-18T12:00:00.000Z";

export function aCell(overrides: Partial<Cell> = {}): Cell {
  return {
    environment: "staging",
    live: {
      sha: "9fceb02aa11bb22cc33dd44ee55ff66aa77bb88c",
      shortSha: "9fceb02",
      version: "v1.4.2",
      deployedAt: "2026-12-18T09:00:00.000Z",
      deployedBy: "ankon",
      kind: "deploy",
    },
    age: { days: 0.1, level: "ok" },
    lastAttempt: null,
    ...overrides,
  };
}

export function aService(overrides: Partial<OverviewService> = {}): OverviewService {
  return {
    name: "api",
    repo: "acme/shop-api",
    cells: [
      aCell({ environment: "dev" }),
      aCell({ environment: "staging" }),
      aCell({ environment: "prod", age: { days: 9, level: "none" } }),
    ],
    promotions: [
      { from: "dev", to: "staging", diff: { state: "in_sync", level: "ok" } },
      {
        from: "staging",
        to: "prod",
        diff: { state: "ahead", aheadBy: 14, level: "warn", truncated: false },
      },
    ],
    ...overrides,
  };
}

export function anOverview(overrides: Partial<Overview> = {}): Overview {
  return {
    generatedAt: GENERATED_AT,
    environments: ["dev", "staging", "prod"],
    services: [aService()],
    ...overrides,
  };
}

export const diff = {
  ahead: (aheadBy: number, truncated = false): DiffSummary => ({
    state: "ahead",
    aheadBy,
    level: "warn",
    truncated,
  }),
};
