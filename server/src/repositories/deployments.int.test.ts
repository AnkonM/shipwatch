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
