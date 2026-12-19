import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { T0, minutesAfterT0 } from "../../test/builders.js";
import { openTestDatabase, type TestDatabase } from "../../test/mongo.js";
import type { NewApiKey } from "../services/ports.js";
import { MongoApiKeyRepo } from "./apiKeys.js";

function aNewKey(overrides: Partial<NewApiKey> = {}): NewApiKey {
  return {
    label: "ci",
    prefix: "sw_Ab3xY",
    keyHash: "a".repeat(64),
    createdAt: T0,
    ...overrides,
  };
}

let db: TestDatabase;
let repo: MongoApiKeyRepo;

beforeAll(async () => {
  db = await openTestDatabase();
  repo = new MongoApiKeyRepo(db.connection);
  await repo.createIndexes();
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.connection.collection("apikeys").deleteMany({});
});

describe("MongoApiKeyRepo", () => {
  it("finds an active key by its hash", async () => {
    const { id } = await repo.create(aNewKey());

    const found = await repo.findActiveByHash("a".repeat(64));

    expect(found).toMatchObject({ id, label: "ci", prefix: "sw_Ab3xY", keyHash: "a".repeat(64) });
    expect(found?.revokedAt).toBeUndefined();
  });

  it("finds nothing for an unknown hash", async () => {
    await repo.create(aNewKey());

    expect(await repo.findActiveByHash("b".repeat(64))).toBeNull();
  });

  it("does not find a revoked key", async () => {
    const { id } = await repo.create(aNewKey());

    await repo.revoke(id, minutesAfterT0(1));

    expect(await repo.findActiveByHash("a".repeat(64))).toBeNull();
  });

  it("stores the revocation time", async () => {
    const { id } = await repo.create(aNewKey());

    await repo.revoke(id, minutesAfterT0(1));

    const stored = await db.connection.collection("apikeys").findOne({});
    expect(stored?.revokedAt).toEqual(minutesAfterT0(1));
  });

  it("records the last use", async () => {
    const { id } = await repo.create(aNewKey());

    await repo.touch(id, minutesAfterT0(3));

    const found = await repo.findActiveByHash("a".repeat(64));
    expect(found?.lastUsedAt).toEqual(minutesAfterT0(3));
  });

  it("lists every active key with a prefix and skips revoked ones", async () => {
    const first = await repo.create(aNewKey({ keyHash: "1".repeat(64), label: "one" }));
    await repo.create(aNewKey({ keyHash: "2".repeat(64), label: "two" }));
    await repo.create(aNewKey({ keyHash: "3".repeat(64), prefix: "sw_Other", label: "three" }));
    await repo.revoke(first.id, T0);

    const found = await repo.findActiveByPrefix("sw_Ab3xY");

    expect(found.map((k) => k.label)).toEqual(["two"]);
  });

  it("refuses a second key with the same hash", async () => {
    await repo.create(aNewKey());

    await expect(repo.create(aNewKey({ label: "again" }))).rejects.toThrow(/duplicate|E11000/i);
  });

  it("keeps a unique index on keyHash, as docs/03 says", async () => {
    const indexes = (await db.connection.collection("apikeys").listIndexes().toArray()) as {
      name: string;
    }[];

    expect(indexes.find((i) => i.name === "keyHash_1")).toMatchObject({
      key: { keyHash: 1 },
      unique: true,
    });
  });

  it("stores no field that could hold the key itself", async () => {
    await repo.create(aNewKey());

    const stored = await db.connection.collection("apikeys").findOne({});

    expect(Object.keys(stored ?? {}).sort()).toEqual(
      ["_id", "createdAt", "keyHash", "label", "prefix"].sort(),
    );
  });

  it("lists every key, revoked ones included, oldest first", async () => {
    const newer = await repo.create(
      aNewKey({ label: "newer", createdAt: minutesAfterT0(2), keyHash: "b".repeat(64) }),
    );
    const older = await repo.create(aNewKey({ label: "older", keyHash: "c".repeat(64) }));
    await repo.revoke(older.id, minutesAfterT0(3));

    const rows = await repo.list();

    expect(rows.map((r) => r.id)).toEqual([older.id, newer.id]);
    expect(rows[0]?.revokedAt).toEqual(minutesAfterT0(3));
  });

  it("finds a key by id, revoked or not", async () => {
    const { id } = await repo.create(aNewKey());
    await repo.revoke(id, minutesAfterT0(1));

    expect(await repo.findById(id)).toMatchObject({ id, label: "ci" });
  });

  it.each(["", "nope", "123", "zzzzzzzzzzzzzzzzzzzzzzzz"])(
    "finds nothing, rather than throwing, for the id %j",
    async (id) => {
      expect(await repo.findById(id)).toBeNull();
    },
  );

  it("finds nothing for a well-formed id no key has", async () => {
    expect(await repo.findById("0".repeat(24))).toBeNull();
  });
});
