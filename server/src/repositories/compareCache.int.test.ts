import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { T0, aCommit, aCompare, minutesAfterT0, sha } from "../../test/builders.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { openTestDatabase, type TestDatabase } from "../../test/mongo.js";
import { MongoCompareCache } from "./compareCache.js";

const REPO = "acme/shop-api";
const BASE = sha("a");
const HEAD = sha("b");
const clock = new FixedClock(minutesAfterT0(3));

let db: TestDatabase;
let cache: MongoCompareCache;
const rows = () => db.connection.collection("comparecache").find({}).toArray();

beforeAll(async () => {
  db = await openTestDatabase();
  cache = new MongoCompareCache(db.connection, clock);
  await cache.createIndexes();
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.connection.collection("comparecache").deleteMany({});
});

describe("MongoCompareCache", () => {
  it("finds nothing for a pair it has not seen", async () => {
    expect(await cache.get(REPO, BASE, HEAD)).toBeNull();
  });

  it("returns exactly what was stored, and nothing else", async () => {
    const result = aCompare({
      status: "diverged",
      aheadBy: 2,
      behindBy: 1,
      totalCommits: 2,
      commits: [aCommit({ sha: sha("1") }), aCommit({ sha: sha("2"), message: "fix: b (#7)" })],
    });
    await cache.put(REPO, BASE, HEAD, result);

    expect(await cache.get(REPO, BASE, HEAD)).toEqual(result);
  });

  it("caches a commit whose message, author or date came back empty", async () => {
    // The gateway falls back to "" for a field GitHub left out; Mongo must still store the answer.
    const commit = aCommit({ message: "", author: "", date: "" });
    const result = aCompare({ aheadBy: 1, totalCommits: 1, commits: [commit] });

    await cache.put(REPO, BASE, HEAD, result);

    expect(await cache.get(REPO, BASE, HEAD)).toEqual(result);
  });

  it("records when the answer was fetched, from the injected clock", async () => {
    await cache.put(REPO, BASE, HEAD, aCompare());

    const [row] = await rows();
    expect(row?.fetchedAt).toEqual(clock.now());
    expect(row?.fetchedAt).not.toEqual(T0);
  });

  it("keys on repo, base and head together", async () => {
    await cache.put(REPO, BASE, HEAD, aCompare());

    expect(await cache.get(REPO, HEAD, BASE)).toBeNull();
    expect(await cache.get(REPO, BASE, sha("c"))).toBeNull();
    expect(await cache.get("acme/other", BASE, HEAD)).toBeNull();
  });

  it("keeps a full 250-commit answer and its real total", async () => {
    const commits = Array.from({ length: 250 }, (_, i) => aCommit({ sha: sha(String(i % 10)) }));
    await cache.put(REPO, BASE, HEAD, aCompare({ aheadBy: 300, totalCommits: 300, commits }));

    const stored = await cache.get(REPO, BASE, HEAD);

    expect(stored?.commits).toHaveLength(250);
    expect(stored?.totalCommits).toBe(300);
  });

  it("never stores more than 250 commits", async () => {
    const commits = Array.from({ length: 260 }, () => aCommit());
    await cache.put(REPO, BASE, HEAD, aCompare({ aheadBy: 260, totalCommits: 260, commits }));

    expect((await cache.get(REPO, BASE, HEAD))?.commits).toHaveLength(250);
  });

  it("ignores a second put for the same pair and keeps the first", async () => {
    await cache.put(REPO, BASE, HEAD, aCompare({ aheadBy: 1, totalCommits: 1 }));

    await expect(
      cache.put(REPO, BASE, HEAD, aCompare({ aheadBy: 9, totalCommits: 9 })),
    ).resolves.toBeUndefined();

    expect((await cache.get(REPO, BASE, HEAD))?.aheadBy).toBe(1);
    expect(await rows()).toHaveLength(1);
  });

  it("takes ten simultaneous puts of one pair without an error and keeps one row", async () => {
    const puts = Array.from({ length: 10 }, () => cache.put(REPO, BASE, HEAD, aCompare()));

    await expect(Promise.all(puts)).resolves.toBeDefined();
    expect(await rows()).toHaveLength(1);
  });

  it("has a unique index on repo, base and head", async () => {
    const indexes = (await db.connection.collection("comparecache").listIndexes().toArray()) as {
      unique?: boolean;
      key: Record<string, number>;
    }[];

    const unique = indexes.find((i) => i.unique === true);
    expect(unique?.key).toEqual({ repo: 1, base: 1, head: 1 });
  });

  it("looks a pair up through the index, not by scanning the collection", async () => {
    await cache.put(REPO, BASE, HEAD, aCompare());

    const plan = await db.connection
      .collection("comparecache")
      .find({ repo: REPO, base: BASE, head: HEAD })
      .explain("queryPlanner");

    expect(JSON.stringify(plan)).toContain("IXSCAN");
    expect(JSON.stringify(plan)).not.toContain("COLLSCAN");
  });
});
