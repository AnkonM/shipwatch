import type {
  Cell,
  Changes,
  DiffSummary,
  Lookup,
  Overview,
  OverviewService,
  PendingCommit,
  ServiceDetail,
  Suspect,
  TimelineEntry,
} from "../api/types.js";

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

export function aCommit(overrides: Partial<PendingCommit> = {}): PendingCommit {
  return {
    sha: "1111111aaaa222222bbbb333333cccc444444dd",
    shortSha: "1111111",
    title: "Fix retry loop",
    author: "sam",
    date: "2026-12-17T10:00:00.000Z",
    url: "https://github.com/acme/shop-api/commit/1111111aaaa222222bbbb333333cccc444444dd",
    prNumbers: [123],
    ...overrides,
  };
}

export function aDetail(overrides: Partial<ServiceDetail> = {}): ServiceDetail {
  return {
    name: "api",
    repo: "acme/shop-api",
    cells: aService().cells,
    promotions: [
      { from: "dev", to: "staging", diff: { state: "in_sync", level: "ok" }, commits: [] },
      {
        from: "staging",
        to: "prod",
        diff: diff.ahead(2),
        commits: [aCommit(), aCommit({ shortSha: "2222222", title: "Add cache", prNumbers: [] })],
      },
    ],
    ...overrides,
  };
}

export function anEntry(overrides: Partial<TimelineEntry> = {}): TimelineEntry {
  return {
    id: "e1",
    environment: "prod",
    sha: "9fceb02aa11bb22cc33dd44ee55ff66aa77bb88c",
    shortSha: "9fceb02",
    version: "v1.4.2",
    status: "success",
    kind: "deploy",
    deployedAt: "2026-12-18T09:00:00.000Z",
    deployedBy: "ankon",
    ...overrides,
  };
}

export function aLookup(overrides: Partial<Lookup> = {}): Lookup {
  return {
    service: "api",
    target: { sha: "abc1234def", shortSha: "abc1234", prNumber: 123, title: "Fix retry loop" },
    state: "ok",
    environments: [
      { environment: "dev", deployedSha: "aaaaaaa1", contained: true },
      { environment: "staging", deployedSha: "bbbbbbb2", contained: false },
      { environment: "prod", deployedSha: null, contained: null, reason: "no_deploy" },
    ],
    ...overrides,
  };
}

export function aSuspect(overrides: Partial<Suspect> = {}): Suspect {
  return {
    rank: 1,
    score: 0.92,
    service: "api",
    environment: "prod",
    sha: "9fceb02aa11bb22cc33dd44ee55ff66aa77bb88c",
    shortSha: "9fceb02",
    version: "v1.4.2",
    kind: "deploy",
    deployedAt: "2026-12-18T11:48:00.000Z",
    deployedBy: "ankon",
    minutesBefore: 12,
    previousSha: "1234567aa11bb22cc33dd44ee55ff66aa77bb88c",
    commitCount: 5,
    ...overrides,
  };
}

export function aChanges(overrides: Partial<Changes> = {}): Changes {
  return {
    at: "2026-12-18T12:00:00.000Z",
    windowMinutes: 120,
    environment: "prod",
    suspects: [aSuspect()],
    ...overrides,
  };
}
