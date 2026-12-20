import { IngestResponseSchema } from "@shipwatch/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { MongoApiKeyRepo } from "../../src/repositories/apiKeys.js";
import { MongoDeploymentsRepo } from "../../src/repositories/deployments.js";
import { createLogger } from "../../src/logger.js";
import { issueApiKey } from "../../src/services/apiKeys.js";
import { T0, aConfig, minutesAfterT0, sha } from "../builders.js";
import { contractAgent, errorOf, expectContract } from "../contract.js";
import { FixedClock } from "../fakes/clock.js";
import { InMemoryCompareCache } from "../fakes/compareCache.js";
import { FakeGitHub } from "../fakes/githubGateway.js";
import { openTestDatabase, type TestDatabase } from "../mongo.js";

const URL = "/api/v1/deployments";
const clock = new FixedClock(minutesAfterT0(10));

let db: TestDatabase;
let app: ReturnType<typeof createApp>;
let apiKeyRepo: MongoApiKeyRepo;
let key: string;
let logText: () => string;

const anEvent = (overrides: Record<string, unknown> = {}) => ({
  service: "api",
  repo: "acme/shop-api",
  environment: "staging",
  sha: sha("a"),
  version: "v1.4.2",
  status: "success",
  deployedAt: T0.toISOString(),
  deployedBy: "ankon",
  idempotencyKey: "8123-api-staging",
  ...overrides,
});

/** `apiKey` null sends no x-api-key header at all (undefined would fall back to the real key). */
const post = (body: unknown, apiKey: string | null = key) => {
  const req = contractAgent(app).post(URL);
  return (apiKey === null ? req : req.set("x-api-key", apiKey)).send(body as object);
};

const stored = () => db.connection.collection("deployments").find({}).toArray();

beforeAll(async () => {
  db = await openTestDatabase();
  const deploymentsRepo = new MongoDeploymentsRepo(db.connection);
  apiKeyRepo = new MongoApiKeyRepo(db.connection);
  await deploymentsRepo.createIndexes();
  await apiKeyRepo.createIndexes();
  const lines: string[] = [];
  logText = () => lines.join("");
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  // Ingest never calls GitHub (AGENTS.md rule 3); a fake that throws on any call proves it.
  app = createApp({
    deploymentsRepo,
    apiKeyRepo,
    gateway: new FakeGitHub(),
    compareCache: new InMemoryCompareCache(),
    clock,
    // These tests fire hundreds of requests from one address; the limiter has its own tests.
    config: aConfig({ RATE_LIMIT_PER_MIN: "100000" }),
    logger,
  });
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.connection.collection("deployments").deleteMany({});
  await db.connection.collection("apikeys").deleteMany({});
  key = (await issueApiKey(apiKeyRepo, clock, "ci")).key;
});

/** The touch is not awaited by the request, so poll briefly for it to land. */
async function lastUsedAt(): Promise<Date | undefined> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const doc = await db.connection.collection("apikeys").findOne({});
    if (doc?.lastUsedAt) return doc.lastUsedAt as Date;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return undefined;
}

describe("POST /deployments: last use of a key", () => {
  it("records it at most once a minute", async () => {
    const start = clock.now();
    try {
      await post(anEvent({ idempotencyKey: "use-1" }));
      expect(await lastUsedAt()).toEqual(start);

      clock.set(new Date(start.getTime() + 30_000));
      await post(anEvent({ idempotencyKey: "use-2" }));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await lastUsedAt()).toEqual(start);

      clock.set(new Date(start.getTime() + 61_000));
      await post(anEvent({ idempotencyKey: "use-3" }));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await lastUsedAt()).toEqual(clock.now());
    } finally {
      clock.set(start);
    }
  });
});

describe("POST /deployments: authentication", () => {
  it("answers 401 for a missing key and stores nothing", async () => {
    const res = await post(anEvent(), null);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHORIZED");
    expect(await stored()).toHaveLength(0);
  });

  it("answers 401 for a wrong key and stores nothing", async () => {
    const res = await post(anEvent(), `sw_${"Z".repeat(43)}`);

    expect(res.status).toBe(401);
    expect(await stored()).toHaveLength(0);
  });

  it("answers 401 for a revoked key and stores nothing", async () => {
    const [record] = await apiKeyRepo.findActiveByPrefix(key.slice(0, 8));
    await apiKeyRepo.revoke(record?.id ?? "", T0);

    const res = await post(anEvent());

    expect(res.status).toBe(401);
    expect(await stored()).toHaveLength(0);
  });

  it("checks the key before the body, so a bad body without a key is a 401, not a 400", async () => {
    const res = await post({ nonsense: true }, null);

    expect(res.status).toBe(401);
  });

  it("never writes the key to the log", async () => {
    await post(anEvent());
    await post(anEvent(), `sw_${"Z".repeat(43)}`);

    expect(logText()).not.toContain(key);
    expect(logText()).not.toContain("ZZZZZZZZZZ");
  });
});

describe("POST /deployments: creating", () => {
  it("answers 201 and stores the fact", async () => {
    const res = await post(anEvent());

    expect(res.status).toBe(201);
    const body = expectContract(IngestResponseSchema, res.body);
    expect(body.duplicate).toBe(false);
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]?._id.toString()).toBe(body.id);
    expect(rows[0]).toMatchObject({
      service: "api",
      repo: "acme/shop-api",
      environment: "staging",
      sha: sha("a"),
      version: "v1.4.2",
      status: "success",
      deployedAt: T0,
      receivedAt: clock.now(),
      deployedBy: "ankon",
      idempotencyKey: "8123-api-staging",
    });
  });

  it("accepts the required fields alone and fills in the receive time", async () => {
    const res = await post({
      service: "api",
      repo: "acme/shop-api",
      environment: "dev",
      sha: sha("a"),
      status: "success",
    });

    expect(res.status).toBe(201);
    const [row] = await stored();
    expect(row?.deployedAt).toEqual(clock.now());
    expect(row?.idempotencyKey).toMatch(/^[0-9a-f]{64}$/);
  });

  it("accepts an uppercase sha and stores it in lowercase", async () => {
    const res = await post(anEvent({ sha: sha("a").toUpperCase() }));

    expect(res.status).toBe(201);
    expect((await stored())[0]?.sha).toBe(sha("a"));
  });

  it("lowercases the service and repository", async () => {
    const res = await post(anEvent({ service: "API", repo: "Acme/Shop-API" }));

    expect(res.status).toBe(201);
    expect((await stored())[0]).toMatchObject({ service: "api", repo: "acme/shop-api" });
  });

  it("stores a failed deployment", async () => {
    const res = await post(anEvent({ status: "failed" }));

    expect(res.status).toBe(201);
    expect((await stored())[0]?.status).toBe("failed");
  });

  it("accepts a deployedAt exactly 5 minutes ahead", async () => {
    const deployedAt = new Date(clock.now().getTime() + 300_000).toISOString();

    expect((await post(anEvent({ deployedAt }))).status).toBe(201);
  });
});

describe("POST /deployments: validation", () => {
  const field = (res: { body: unknown }) => (errorOf(res).details ?? []).map((d) => d.path);

  it.each([
    { name: "a sha shorter than 40 characters", change: { sha: "abc1234" }, path: "sha" },
    {
      name: "a sha with non-hex characters",
      change: { sha: `g${sha("a").slice(1)}` },
      path: "sha",
    },
    {
      name: "an environment with bad characters",
      change: { environment: "Prod_EU" },
      path: "environment",
    },
    { name: "an unknown status", change: { status: "rolled_back" }, path: "status" },
    { name: "a repo without an owner", change: { repo: "shop-api" }, path: "repo" },
    {
      name: "a deployedAt that is not a date",
      change: { deployedAt: "yesterday" },
      path: "deployedAt",
    },
    {
      name: "a deployedAt more than 5 minutes in the future",
      change: { deployedAt: new Date(clock.now().getTime() + 300_001).toISOString() },
      path: "deployedAt",
    },
    {
      name: "an idempotency key over 128 characters",
      change: { idempotencyKey: "k".repeat(129) },
      path: "idempotencyKey",
    },
  ])("answers 400 with the failing path for $name", async ({ change, path }) => {
    const res = await post(anEvent(change));

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
    expect(field(res)).toEqual([path]);
    expect(await stored()).toHaveLength(0);
  });

  it.each(["service", "repo", "environment", "sha", "status"])(
    "answers 400 naming %s when it is missing",
    async (missing) => {
      const body: Record<string, unknown> = anEvent();
      delete body[missing];

      const res = await post(body);

      expect(res.status).toBe(400);
      expect(field(res)).toEqual([missing]);
    },
  );

  it("rejects an unknown field and names it", async () => {
    const res = await post(anEvent({ branch: "main" }));

    expect(res.status).toBe(400);
    expect(field(res)).toEqual(["branch"]);
    expect(await stored()).toHaveLength(0);
  });

  it("reports every bad field at once", async () => {
    const res = await post(anEvent({ sha: "x", environment: "BAD", status: "nope" }));

    expect(field(res).sort()).toEqual(["environment", "sha", "status"]);
  });

  it("answers 400 for a body that is not an object", async () => {
    const res = await contractAgent(app).post(URL).set("x-api-key", key).send([1, 2, 3]);

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
  });

  it("answers 400 when there is no body at all", async () => {
    const res = await contractAgent(app).post(URL).set("x-api-key", key);

    expect(res.status).toBe(400);
  });

  it("answers 400 for malformed JSON with a key", async () => {
    const res = await contractAgent(app)
      .post(URL)
      .set("x-api-key", key)
      .set("content-type", "application/json")
      .send("{broken");

    expect(res.status).toBe(400);
  });

  it("answers 413 for a body over 100 kB and stores nothing", async () => {
    const res = await post(anEvent({ version: "v", deployedBy: "x".repeat(101 * 1024) }));

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("PAYLOAD_TOO_LARGE");
    expect(await stored()).toHaveLength(0);
  });
});

describe("POST /deployments: idempotency", () => {
  it("answers 200 duplicate:true for a repeated key and keeps one row", async () => {
    const first = expectContract(IngestResponseSchema, (await post(anEvent())).body);

    const again = await post(anEvent());

    expect(again.status).toBe(200);
    expect(expectContract(IngestResponseSchema, again.body)).toEqual({
      id: first.id,
      duplicate: true,
    });
    expect(await stored()).toHaveLength(1);
  });

  it("keeps the first event when a repeated key arrives with a different payload", async () => {
    await post(anEvent());

    const again = await post(anEvent({ sha: sha("b") }));

    expect(again.status).toBe(200);
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sha).toBe(sha("a"));
  });

  it("recognises a retry without a client key by the derived key", async () => {
    const withoutKey = anEvent({ idempotencyKey: undefined });

    const first = await post(withoutKey);
    const second = await post(withoutKey);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(await stored()).toHaveLength(1);
  });

  it("treats two spellings of the same instant as one deployment when no key is given", async () => {
    const spellings = [
      "2026-12-18T09:00:00Z",
      "2026-12-18T09:00:00.000Z",
      "2026-12-18T10:00:00+01:00",
    ];

    const statuses: number[] = [];
    for (const deployedAt of spellings) {
      statuses.push((await post(anEvent({ idempotencyKey: undefined, deployedAt }))).status);
    }

    expect(statuses).toEqual([201, 200, 200]);
    expect(await stored()).toHaveLength(1);
  });

  it("stores a failed and a successful report for the same moment as two rows", async () => {
    const same = { idempotencyKey: undefined, deployedAt: "2026-12-01T10:00:00Z" };

    const failed = await post(anEvent({ ...same, status: "failed" }));
    const success = await post(anEvent({ ...same, status: "success" }));

    expect([failed.status, success.status]).toEqual([201, 201]);
    expect(await stored()).toHaveLength(2);
  });

  it("stores exactly one row when 20 identical posts arrive at once", async () => {
    const responses = await Promise.all(Array.from({ length: 20 }, () => post(anEvent())));

    const bodies = responses.map((res) => expectContract(IngestResponseSchema, res.body));
    expect(responses.map((r) => r.status).sort()).toEqual([...Array<number>(19).fill(200), 201]);
    expect(bodies.filter((b) => !b.duplicate)).toHaveLength(1);
    expect(new Set(bodies.map((b) => b.id)).size).toBe(1);
    expect(await stored()).toHaveLength(1);
  });

  it("never answers 5xx when many identical events arrive at once with no idempotency key", async () => {
    // The key is derived from the event, so the loser of each race must still get the winner's id.
    const spellings = [
      "2026-12-01T10:00:00Z",
      "2026-12-01T10:00:00.000Z",
      "2026-12-01T11:00:00+01:00",
    ];
    for (const round of ["a", "b", "c", "d", "e"]) {
      const posts = Array.from({ length: 60 }, (_, i) =>
        post(
          anEvent({
            idempotencyKey: undefined,
            sha: sha(round),
            deployedAt: spellings[i % spellings.length],
          }),
        ),
      );

      const responses = await Promise.all(posts);

      expect(responses.filter((r) => r.status >= 500)).toHaveLength(0);
      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.filter((r) => r.status === 200)).toHaveLength(59);
    }
    expect(await stored()).toHaveLength(5);
  });

  it("stores every service when one CI run deploys several to the same environment", async () => {
    const runId = "8123";
    const posts = ["api", "web", "worker"].map((service) =>
      post(
        anEvent({
          service,
          repo: `acme/${service}`,
          idempotencyKey: `${runId}-${service}-staging`,
        }),
      ),
    );

    const statuses = (await Promise.all(posts)).map((res) => res.status);

    expect(statuses).toEqual([201, 201, 201]);
    expect(await stored()).toHaveLength(3);
  });
});

describe("POST /deployments: repository pinning", () => {
  it("answers 409 when the repo differs from the one the service started with", async () => {
    await post(anEvent());

    const res = await post(anEvent({ repo: "acme/other", idempotencyKey: "another" }));

    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("CONFLICT");
    expect(await stored()).toHaveLength(1);
  });

  // Known limitation, accepted for v1 (docs/03 and ADR-0002): two first events for a new service
  // that name different repos can both be stored. Either answer is fine; a crash is not.
  it("answers 201 or 409, never an error, when two first events name different repos at once", async () => {
    const responses = await Promise.all([
      post(anEvent({ service: "race", repo: "acme/first", idempotencyKey: "r1" })),
      post(anEvent({ service: "race", repo: "acme/second", idempotencyKey: "r2" })),
    ]);

    const statuses = responses.map((r) => r.status).sort();
    expect(statuses.every((s) => s === 201 || s === 409)).toBe(true);
    expect(statuses).toContain(201);
    expect((await stored()).length).toBe(statuses.filter((s) => s === 201).length);
  });

  it("lets a different service use a different repo", async () => {
    await post(anEvent());

    const res = await post(anEvent({ service: "web", repo: "acme/web", idempotencyKey: "web-1" }));

    expect(res.status).toBe(201);
  });
});
