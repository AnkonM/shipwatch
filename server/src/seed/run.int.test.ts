import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aCommit, sha } from "../../test/builders.js";
import { FixedClock } from "../../test/fakes/clock.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { openTestDatabase, type TestDatabase } from "../../test/mongo.js";
import { MongoDeploymentsRepo } from "../repositories/deployments.js";
import { createIngestService } from "../services/ingest.js";
import { runSeed } from "./run.js";

const ANCHOR = new Date("2026-12-18T12:00:00.000Z");
const REPO = "acme/shop-api";
const COMMITS = Array.from({ length: 40 }, (_, i) => aCommit({ sha: sha(`seed${i}`) }));

let db: TestDatabase;
let repo: MongoDeploymentsRepo;
const rows = () => db.connection.collection("deployments").find({}).sort({ _id: 1 }).toArray();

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

describe("runSeed on a real database", () => {
  it("leaves identical rows, ids included, when it runs twice", async () => {
    const github = new FakeGitHub().whenListCommits(REPO, COMMITS);
    const ingest = createIngestService({ deploymentsRepo: repo, clock: new FixedClock(ANCHOR) });
    const seed = () => runSeed({ repo: REPO, gateway: github, ingest, anchor: ANCHOR });

    const first = await seed();
    const afterFirst = await rows();
    const second = await seed();
    const afterSecond = await rows();

    expect(afterFirst).toHaveLength(first.events);
    expect(second).toMatchObject({ created: 0, duplicates: first.events });
    expect(afterSecond).toEqual(afterFirst);
  });

  it("makes services the read side can list, all pinned to the one repo", async () => {
    const github = new FakeGitHub().whenListCommits(REPO, COMMITS);
    const ingest = createIngestService({ deploymentsRepo: repo, clock: new FixedClock(ANCHOR) });
    await runSeed({ repo: REPO, gateway: github, ingest, anchor: ANCHOR });

    expect(await repo.listServices()).toEqual([
      { name: "api", repo: REPO },
      { name: "web", repo: REPO },
      { name: "worker", repo: REPO },
    ]);
  });
});
