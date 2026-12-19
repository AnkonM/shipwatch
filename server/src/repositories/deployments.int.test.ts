import { Types } from "mongoose";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { T0, minutesAfterT0, sha } from "../../test/builders.js";
import { openTestDatabase, type TestDatabase } from "../../test/mongo.js";
import { DuplicateError, type NewDeployment } from "../services/ports.js";
import { MongoDeploymentsRepo, mapDuplicateKeyError } from "./deployments.js";
import { createMongoConnection } from "./mongo.js";

function aNewDeployment(overrides: Partial<NewDeployment> = {}): NewDeployment {
  return {
    service: "api",
    repo: "acme/shop-api",
    environment: "staging",
    sha: sha("a"),
    version: "v1.4.2",
    status: "success",
    deployedAt: T0,
    receivedAt: minutesAfterT0(1),
    deployedBy: "ankon",
    idempotencyKey: "8123-api-staging",
    ...overrides,
  };
}

interface IndexInfo {
  name: string;
  key: Record<string, number>;
  unique?: boolean;
}

let db: TestDatabase;
let repo: MongoDeploymentsRepo;

beforeAll(async () => {
  db = await openTestDatabase();
  repo = new MongoDeploymentsRepo(db.connection);
  await repo.createIndexes();
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.connection.collection("deployments").deleteMany({});
});

describe("MongoDeploymentsRepo.insert", () => {
  it("stores a new fact and returns its id", async () => {
    const result = await repo.insert(aNewDeployment());

    expect(result.duplicate).toBe(false);
    const stored = await db.connection.collection("deployments").findOne({});
    expect(stored?._id.toString()).toBe(result.id);
    expect(stored).toMatchObject({ service: "api", sha: sha("a"), deployedAt: T0 });
  });

  it("returns the stored id and writes nothing for a repeated idempotency key", async () => {
    const first = await repo.insert(aNewDeployment());

    const second = await repo.insert(aNewDeployment({ sha: sha("b") }));

    expect(second).toEqual({ id: first.id, duplicate: true });
    const rows = await db.connection.collection("deployments").find({}).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.sha).toBe(sha("a"));
  });

  it("stores one row when the same event is inserted concurrently", async () => {
    const results = await Promise.all(
      Array.from({ length: 20 }, () => repo.insert(aNewDeployment())),
    );

    expect(results.filter((r) => !r.duplicate)).toHaveLength(1);
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await db.connection.collection("deployments").countDocuments()).toBe(1);
  });
});

describe("mapDuplicateKeyError", () => {
  it("maps a unique index violation to a DuplicateError", async () => {
    const collection = db.connection.collection("deployments");
    await collection.insertOne({ idempotencyKey: "k" });
    const violation = await collection.insertOne({ idempotencyKey: "k" }).catch((e: unknown) => e);

    const mapped = mapDuplicateKeyError(violation);

    expect(mapped).toBeInstanceOf(DuplicateError);
    expect((mapped as DuplicateError).cause).toBe(violation);
  });

  it("passes any other error through unchanged", () => {
    const other = new Error("network down");

    expect(mapDuplicateKeyError(other)).toBe(other);
  });
});

describe("MongoDeploymentsRepo indexes", () => {
  it("creates the three documented indexes, unique on the idempotency key", async () => {
    const collection = db.connection.collection("deployments");
    const indexes = (await collection.listIndexes().toArray()) as IndexInfo[];

    const byName = Object.fromEntries(indexes.map((i) => [i.name, i]));
    expect(byName["idempotencyKey_1"]).toMatchObject({ key: { idempotencyKey: 1 }, unique: true });
    expect(byName["service_1_environment_1_deployedAt_-1"]).toMatchObject({
      key: { service: 1, environment: 1, deployedAt: -1 },
    });
    expect(byName["deployedAt_-1"]).toMatchObject({ key: { deployedAt: -1 } });
  });
});

describe("MongoDeploymentsRepo.repoForService", () => {
  it("returns null for a service with no events", async () => {
    expect(await repo.repoForService("api")).toBeNull();
  });

  it("returns the repo of the service's first event", async () => {
    await repo.insert(aNewDeployment({ idempotencyKey: "first", repo: "acme/shop-api" }));
    await repo.insert(aNewDeployment({ idempotencyKey: "second", repo: "acme/other" }));

    expect(await repo.repoForService("api")).toBe("acme/shop-api");
  });

  it("pins the repo of the lowest _id, not of whichever row Mongo returns first", async () => {
    // Natural order is insertion order, which would hide a missing sort; so write the newer id first.
    const collection = db.connection.collection("deployments");
    const row = { service: "api", environment: "staging" };
    // The unique index applies to raw writes too, so each row needs its own key.
    await collection.insertOne({
      ...row,
      _id: new Types.ObjectId("000000000000000000000002"),
      idempotencyKey: "newer",
      repo: "acme/other",
    });
    await collection.insertOne({
      ...row,
      _id: new Types.ObjectId("000000000000000000000001"),
      idempotencyKey: "older",
      repo: "acme/shop-api",
    });

    expect(await repo.repoForService("api")).toBe("acme/shop-api");
  });

  it("pins the repo even when the first event failed", async () => {
    await repo.insert(aNewDeployment({ status: "failed" }));

    expect(await repo.repoForService("api")).toBe("acme/shop-api");
  });

  it("ignores other services", async () => {
    await repo.insert(aNewDeployment({ service: "web", repo: "acme/web" }));

    expect(await repo.repoForService("api")).toBeNull();
  });
});

describe("MongoDeploymentsRepo.ping", () => {
  it("resolves while the database answers", async () => {
    await expect(repo.ping()).resolves.toBeUndefined();
  });
});

describe("a connection that has not reached Mongo", () => {
  // Port 1 is never a mongod. The short timeout only lets close() finish quickly; the write is
  // expected to fail before any timeout, which the "initial connection" message proves.
  function unreachableConnection() {
    const connection = createMongoConnection("mongodb://127.0.0.1:1/shipwatch", {
      serverSelectionTimeoutMS: 200,
    });
    connection.on("error", () => {});
    connection.asPromise().catch(() => {});
    return connection;
  }

  it("rejects writes at once instead of buffering them until Mongo returns", async () => {
    const connection = unreachableConnection();
    try {
      await expect(new MongoDeploymentsRepo(connection).insert(aNewDeployment())).rejects.toThrow(
        /initial connection/,
      );
    } finally {
      await connection.close();
    }
  });

  it("fails the readiness ping", async () => {
    const connection = unreachableConnection();
    try {
      await expect(new MongoDeploymentsRepo(connection).ping()).rejects.toThrow();
    } finally {
      await connection.close();
    }
  });
});

describe("MongoDeploymentsRepo: read queries", () => {
  const key = (() => {
    let n = 0;
    return () => `read-${(n += 1)}`;
  })();
  const put = (overrides: Partial<NewDeployment>) =>
    repo.insert(aNewDeployment({ idempotencyKey: key(), ...overrides }));

  it("lists each service once, by name, with the repo of its first event", async () => {
    await put({ service: "web", repo: "acme/web" });
    await put({ service: "api", repo: "acme/shop-api" });
    await put({ service: "api", repo: "acme/shop-api", environment: "prod" });

    expect(await repo.listServices()).toEqual([
      { name: "api", repo: "acme/shop-api" },
      { name: "web", repo: "acme/web" },
    ]);
  });

  it("lists nothing for an empty database", async () => {
    expect(await repo.listServices()).toEqual([]);
    expect(await repo.environments()).toEqual([]);
  });

  it("lists every environment name once", async () => {
    await put({ environment: "dev" });
    await put({ environment: "prod", service: "web" });
    await put({ environment: "dev", service: "web" });

    expect((await repo.environments()).sort()).toEqual(["dev", "prod"]);
  });

  it("returns a service's events from the given time on, and nothing from other services", async () => {
    await put({ deployedAt: minutesAfterT0(-60) });
    await put({ deployedAt: minutesAfterT0(0) });
    await put({ deployedAt: minutesAfterT0(10) });
    await put({ deployedAt: minutesAfterT0(10), service: "web", repo: "acme/web" });

    const facts = await repo.recentByService("api", T0);

    expect(facts.map((f) => f.deployedAt.getTime()).sort()).toEqual([
      T0.getTime(),
      minutesAfterT0(10).getTime(),
    ]);
  });

  it("returns facts in the domain shape, with the id as a string and no extra fields", async () => {
    const { id } = await put({ version: "v9", deployedBy: "ci" });

    const [fact] = await repo.recentByService("api", minutesAfterT0(-1));

    expect(fact).toEqual({
      id,
      environment: "staging",
      sha: sha("a"),
      status: "success",
      deployedAt: T0,
      version: "v9",
      deployedBy: "ci",
    });
  });

  it("leaves out version and deployedBy when the event had none", async () => {
    await put({ version: undefined, deployedBy: undefined });

    const [fact] = await repo.recentByService("api", minutesAfterT0(-1));

    expect(fact).not.toHaveProperty("version");
    expect(fact).not.toHaveProperty("deployedBy");
  });

  it("returns the latest success per environment, whatever its age, and ignores failures", async () => {
    await put({ environment: "dev", sha: sha("1"), deployedAt: minutesAfterT0(-500_000) });
    await put({ environment: "dev", sha: sha("2"), deployedAt: minutesAfterT0(-400_000) });
    await put({ environment: "dev", sha: sha("3"), status: "failed", deployedAt: T0 });
    await put({ environment: "prod", sha: sha("4"), deployedAt: minutesAfterT0(-1) });
    await put({ environment: "dev", sha: sha("9"), service: "web", repo: "acme/web" });

    const latest = await repo.latestSuccessByEnvironment("api");

    expect(latest.map((f) => [f.environment, f.sha]).sort()).toEqual([
      ["dev", sha("2")],
      ["prod", sha("4")],
    ]);
  });

  it("picks the later id when two successes share a time, like deriveTimeline does", async () => {
    await put({ sha: sha("1"), deployedAt: T0 });
    const second = await put({ sha: sha("2"), deployedAt: T0 });

    const [latest] = await repo.latestSuccessByEnvironment("api");

    expect(latest?.id).toBe(second.id);
  });

  it("returns every service's events from the given time on, each with its service name", async () => {
    await put({ service: "api", deployedAt: minutesAfterT0(-60) });
    const apiId = await put({ service: "api", deployedAt: minutesAfterT0(0), environment: "prod" });
    const webId = await put({ service: "web", repo: "acme/web", deployedAt: minutesAfterT0(5) });

    const facts = await repo.recentAll(T0, minutesAfterT0(60));

    expect(facts.map((f) => [f.service, f.id]).sort()).toEqual(
      [
        ["api", apiId.id],
        ["web", webId.id],
      ].sort(),
    );
    expect(facts.find((f) => f.service === "api")).toMatchObject({
      environment: "prod",
      sha: sha("a"),
      status: "success",
      deployedAt: T0,
    });
  });

  it("stops at the end time, both ends included, and leaves later events out", async () => {
    await put({ sha: sha("start"), deployedAt: minutesAfterT0(0) });
    await put({ sha: sha("end"), deployedAt: minutesAfterT0(10) });
    await put({ sha: sha("after"), deployedAt: new Date(minutesAfterT0(10).getTime() + 1) });

    const facts = await repo.recentAll(minutesAfterT0(0), minutesAfterT0(10));

    expect(facts.map((f) => f.sha).sort()).toEqual([sha("end"), sha("start")].sort());
  });

  it("includes failed events, because a deploy that failed is still part of the history", async () => {
    await put({ status: "failed", deployedAt: T0 });

    expect((await repo.recentAll(T0, minutesAfterT0(60))).map((f) => f.status)).toEqual(["failed"]);
  });

  it("returns nothing when nothing is that recent", async () => {
    await put({ deployedAt: minutesAfterT0(-60) });

    expect(await repo.recentAll(T0, minutesAfterT0(60))).toEqual([]);
  });

  it("reads recent events through the deployedAt index, not by scanning the collection", async () => {
    await put({});

    const plan = await db.connection
      .collection("deployments")
      .find({ deployedAt: { $gte: T0 } })
      .explain("queryPlanner");

    expect(JSON.stringify(plan)).toContain("IXSCAN");
    expect(JSON.stringify(plan)).not.toContain("COLLSCAN");
  });

  it("reads through the compound index, not by scanning the collection", async () => {
    await put({});
    const events = db.connection.collection("deployments");

    const recent = await events
      .find({ service: "api", deployedAt: { $gte: T0 } })
      .explain("queryPlanner");
    const latest = await events
      .aggregate([
        { $match: { service: "api", status: "success" } },
        { $sort: { environment: 1, deployedAt: -1, _id: -1 } },
        { $group: { _id: "$environment", first: { $first: "$_id" } } },
      ])
      .explain("queryPlanner");

    expect(JSON.stringify(recent)).toContain("IXSCAN");
    expect(JSON.stringify(recent)).not.toContain("COLLSCAN");
    expect(JSON.stringify(latest)).toContain("IXSCAN");
    expect(JSON.stringify(latest)).not.toContain("COLLSCAN");
  });
});
