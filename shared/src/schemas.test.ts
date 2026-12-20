import { describe, expect, it } from "vitest";
import {
  ChangesQuerySchema,
  ChangesResponseSchema,
  DeploymentEventSchema,
  DeploymentFactSchema,
  DiffSummarySchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  IngestResponseSchema,
  LookupQuerySchema,
  LookupResponseSchema,
  OverviewResponseSchema,
  ReadyResponseSchema,
  ServiceDetailResponseSchema,
  TimelineQuerySchema,
  TimelineResponseSchema,
} from "./schemas.js";

const SHA = "9fceb02d0ae598e95dc970b74767f19372d61af8";
const SHA2 = "1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d";
const AT = "2026-12-18T09:30:00.000Z";

/** The docs/03 ingest example; every test starts from it and changes one thing. */
const event = {
  service: "api",
  repo: "acme/shop-api",
  environment: "staging",
  sha: SHA,
  version: "v1.4.2",
  status: "success",
  deployedAt: "2026-12-18T09:30:00Z",
  deployedBy: "ankon",
  idempotencyKey: "8123-api-staging",
};

/** Dotted paths of every issue, so tests can assert which field was rejected. */
function failedPaths(result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) {
  return result.error?.issues.map((issue) => issue.path.join(".")) ?? [];
}

describe("DeploymentEventSchema (POST /deployments)", () => {
  it("accepts the docs/03 example", () => {
    expect(DeploymentEventSchema.safeParse(event).success).toBe(true);
  });

  it("accepts only the required fields", () => {
    const { service, repo, environment, sha, status } = event;
    expect(
      DeploymentEventSchema.safeParse({ service, repo, environment, sha, status }).success,
    ).toBe(true);
  });

  it.each(["service", "repo", "environment", "sha", "status"])("rejects a missing %s", (field) => {
    const body: Record<string, unknown> = { ...event };
    delete body[field];
    expect(failedPaths(DeploymentEventSchema.safeParse(body))).toContain(field);
  });

  it("rejects unknown fields", () => {
    const result = DeploymentEventSchema.safeParse({ ...event, branch: "main" });
    expect(result.success).toBe(false);
  });

  it("accepts an uppercase sha and stores it lowercased", () => {
    const parsed = DeploymentEventSchema.parse({ ...event, sha: SHA.toUpperCase() });
    expect(parsed.sha).toBe(SHA);
  });

  it("lowercases the service and repo", () => {
    const parsed = DeploymentEventSchema.parse({ ...event, service: "API", repo: "Acme/Shop-API" });
    expect(parsed).toMatchObject({ service: "api", repo: "acme/shop-api" });
  });

  it.each([
    { name: "a sha that is not 40 characters", field: "sha", value: SHA.slice(0, 39) },
    { name: "a sha with non-hex characters", field: "sha", value: `g${SHA.slice(1)}` },
    { name: "an environment with invalid characters", field: "environment", value: "prod_eu" },
    {
      name: "an environment longer than 32 characters",
      field: "environment",
      value: "e".repeat(33),
    },
    { name: "a service starting with a dot", field: "service", value: ".api" },
    { name: "a service longer than 63 characters", field: "service", value: "s".repeat(64) },
    { name: "a repo without an owner", field: "repo", value: "shop-api" },
    { name: "a repo named ..", field: "repo", value: "acme/.." },
    { name: "a repo named .", field: "repo", value: "acme/." },
    { name: "an unknown status", field: "status", value: "rolled_back" },
    { name: "a version longer than 64 characters", field: "version", value: "v".repeat(65) },
    { name: "a deployedBy longer than 64 characters", field: "deployedBy", value: "d".repeat(65) },
    {
      name: "an idempotency key longer than 128 characters",
      field: "idempotencyKey",
      value: "k".repeat(129),
    },
    { name: "a deployedAt that is not an ISO date-time", field: "deployedAt", value: "18/12/2026" },
  ])("rejects $name", ({ field, value }) => {
    expect(failedPaths(DeploymentEventSchema.safeParse({ ...event, [field]: value }))).toEqual([
      field,
    ]);
  });

  it("accepts a deployedAt with a UTC offset", () => {
    const result = DeploymentEventSchema.safeParse({
      ...event,
      deployedAt: "2026-12-18T10:30:00+01:00",
    });
    expect(result.success).toBe(true);
  });
});

describe("DeploymentFactSchema (domain shape)", () => {
  it("uses a Date for deployedAt, unlike the wire format", () => {
    const fact = {
      id: "1",
      environment: "prod",
      sha: SHA,
      status: "success",
      deployedAt: new Date(AT),
    };
    expect(DeploymentFactSchema.safeParse(fact).success).toBe(true);
    expect(DeploymentFactSchema.safeParse({ ...fact, deployedAt: AT }).success).toBe(false);
  });
});

describe("IngestResponseSchema and ErrorResponseSchema", () => {
  it("accepts created and duplicate responses", () => {
    expect(IngestResponseSchema.safeParse({ id: "abc", duplicate: false }).success).toBe(true);
    expect(IngestResponseSchema.safeParse({ id: "abc", duplicate: true }).success).toBe(true);
  });

  it("accepts the docs/03 error example", () => {
    const body = {
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request",
        details: [{ path: "sha", message: "must be 40 hex characters" }],
      },
    };
    expect(ErrorResponseSchema.safeParse(body).success).toBe(true);
  });

  it("rejects an error code that docs/03 does not list", () => {
    const body = { error: { code: "TEAPOT", message: "short and stout" } };
    expect(ErrorResponseSchema.safeParse(body).success).toBe(false);
  });
});

describe("DiffSummarySchema", () => {
  it.each([
    { state: "in_sync", level: "ok" },
    { state: "ahead", aheadBy: 14, level: "warn", truncated: false },
    { state: "target_ahead", targetAheadBy: 2, level: "warn" },
    { state: "diverged", aheadBy: 1, targetAheadBy: 3, level: "warn" },
    { state: "unknown", level: "none" },
    { state: "unavailable", level: "none" },
  ])("accepts the $state variant", (diff) => {
    expect(DiffSummarySchema.safeParse(diff).success).toBe(true);
  });

  it.each([
    { name: "ahead without aheadBy", diff: { state: "ahead", level: "ok", truncated: false } },
    { name: "in_sync with a warn level", diff: { state: "in_sync", level: "warn" } },
    { name: "unavailable with an ok level", diff: { state: "unavailable", level: "ok" } },
    { name: "an unknown state", diff: { state: "sideways", level: "none" } },
  ])("rejects $name", ({ diff }) => {
    expect(DiffSummarySchema.safeParse(diff).success).toBe(false);
  });
});

const live = {
  sha: SHA,
  shortSha: SHA.slice(0, 7),
  version: "v1.4.2",
  deployedAt: AT,
  deployedBy: "ankon",
  kind: "deploy",
};
const cell = { environment: "staging", live, age: { days: 0.1, level: "ok" }, lastAttempt: null };

describe("OverviewResponseSchema", () => {
  const overview = {
    generatedAt: "2026-12-18T12:00:00.000Z",
    environments: ["dev", "staging", "prod"],
    services: [
      {
        name: "api",
        repo: "acme/shop-api",
        cells: [
          cell,
          {
            environment: "prod",
            live: null,
            age: { days: 0, level: "none" },
            lastAttempt: { status: "failed", at: AT, sha: SHA2 },
          },
        ],
        promotions: [
          {
            from: "staging",
            to: "prod",
            diff: { state: "unknown", level: "none" },
          },
        ],
      },
    ],
  };

  it("accepts an overview shaped like docs/03, including a never-deployed cell", () => {
    expect(OverviewResponseSchema.safeParse(overview).success).toBe(true);
  });

  it("accepts an empty overview", () => {
    const empty = { generatedAt: AT, environments: [], services: [] };
    expect(OverviewResponseSchema.safeParse(empty).success).toBe(true);
  });

  it("rejects a live version labelled failed", () => {
    const bad = structuredClone(overview);
    bad.services[0]!.cells[0]!.live!.kind = "failed";
    expect(OverviewResponseSchema.safeParse(bad).success).toBe(false);
  });
});

describe("ServiceDetailResponseSchema", () => {
  const commit = {
    sha: SHA2,
    shortSha: SHA2.slice(0, 7),
    title: "fix: retry loop (#123)",
    author: "ankon",
    date: AT,
    url: `https://github.com/acme/shop-api/commit/${SHA2}`,
    prNumbers: [123],
  };
  const detail = (commits: unknown[]) => ({
    name: "api",
    repo: "acme/shop-api",
    cells: [cell],
    promotions: [
      {
        from: "dev",
        to: "staging",
        diff: { state: "ahead", aheadBy: commits.length, level: "ok", truncated: false },
        commits,
      },
    ],
  });

  it("accepts a promotion with pending commits", () => {
    expect(ServiceDetailResponseSchema.safeParse(detail([commit])).success).toBe(true);
  });

  it("rejects more than 50 pending commits", () => {
    const many = Array.from({ length: 51 }, () => commit);
    expect(ServiceDetailResponseSchema.safeParse(detail(many)).success).toBe(false);
  });
});

describe("TimelineQuerySchema and TimelineResponseSchema", () => {
  it("defaults limit to 50 and coerces it from the query string", () => {
    expect(TimelineQuerySchema.parse({}).limit).toBe(50);
    expect(TimelineQuerySchema.parse({ limit: "200" }).limit).toBe(200);
  });

  it.each(["0", "201", "1.5", "ten"])("rejects limit %s", (limit) => {
    expect(TimelineQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it("rejects unknown query parameters", () => {
    expect(TimelineQuerySchema.safeParse({ page: "2" }).success).toBe(false);
  });

  it("accepts a page of entries with a next cursor", () => {
    const page = {
      entries: [
        {
          id: "1",
          environment: "prod",
          sha: SHA,
          shortSha: SHA.slice(0, 7),
          status: "failed",
          kind: "failed",
          deployedAt: AT,
        },
      ],
      nextBefore: "opaque-cursor",
    };
    expect(TimelineResponseSchema.safeParse(page).success).toBe(true);
    expect(TimelineResponseSchema.safeParse({ ...page, nextBefore: null }).success).toBe(true);
  });
});

describe("LookupQuerySchema and LookupResponseSchema", () => {
  it.each([
    { name: "a PR number", query: { service: "api", pr: "123" } },
    { name: "a short sha", query: { service: "api", sha: "9fceb02" } },
    { name: "a full sha", query: { service: "api", sha: SHA } },
  ])("accepts a lookup by $name", ({ query }) => {
    expect(LookupQuerySchema.safeParse(query).success).toBe(true);
  });

  it.each([
    { name: "neither pr nor sha", query: { service: "api" } },
    { name: "both pr and sha", query: { service: "api", pr: "1", sha: "9fceb02" } },
    { name: "a 6-character sha", query: { service: "api", sha: "9fceb0" } },
    { name: "PR number 0", query: { service: "api", pr: "0" } },
    { name: "a missing service", query: { pr: "1" } },
  ])("rejects $name", ({ query }) => {
    expect(LookupQuerySchema.safeParse(query).success).toBe(false);
  });

  it("accepts the docs/03 lookup shape, including an environment with no deploy", () => {
    const body = {
      service: "api",
      target: { sha: SHA, shortSha: SHA.slice(0, 7), prNumber: 123, title: "Fix retry loop" },
      state: "ok",
      environments: [
        { environment: "dev", deployedSha: SHA, contained: true },
        { environment: "prod", deployedSha: null, contained: null, reason: "no_deploy" },
      ],
    };
    expect(LookupResponseSchema.safeParse(body).success).toBe(true);
  });
});

describe("ChangesQuerySchema and ChangesResponseSchema", () => {
  it("defaults windowMinutes to 120", () => {
    expect(ChangesQuerySchema.parse({ at: AT }).windowMinutes).toBe(120);
  });

  it.each(["0", "1441"])("rejects windowMinutes %s", (windowMinutes) => {
    expect(ChangesQuerySchema.safeParse({ at: AT, windowMinutes }).success).toBe(false);
  });

  it("requires an ISO at", () => {
    expect(ChangesQuerySchema.safeParse({}).success).toBe(false);
    expect(ChangesQuerySchema.safeParse({ at: "yesterday" }).success).toBe(false);
  });

  it("accepts the docs/03 suspects shape, with nullable previousSha and commitCount", () => {
    const suspect = {
      rank: 1,
      score: 0.92,
      service: "api",
      environment: "prod",
      sha: SHA,
      shortSha: SHA.slice(0, 7),
      version: "v1.4.2",
      kind: "deploy",
      deployedAt: AT,
      deployedBy: "ankon",
      minutesBefore: 12,
      previousSha: null,
      commitCount: null,
    };
    const body = { at: AT, windowMinutes: 120, environment: "prod", suspects: [suspect] };
    expect(ChangesResponseSchema.safeParse(body).success).toBe(true);
    const fractional = { ...body, suspects: [{ ...suspect, minutesBefore: 12.5 }] };
    expect(ChangesResponseSchema.safeParse(fractional).success).toBe(false);
  });
});

describe("Health and ready responses", () => {
  it("accepts the docs/03 shapes", () => {
    expect(HealthResponseSchema.safeParse({ status: "ok" }).success).toBe(true);
    expect(ReadyResponseSchema.safeParse({ status: "ok" }).success).toBe(true);
    expect(ReadyResponseSchema.safeParse({ status: "unavailable", check: "mongo" }).success).toBe(
      true,
    );
  });
});
