import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorOf } from "../../../test/contract.js";
import { T0, minutesAfterT0 } from "../../../test/builders.js";
import { FakeApiKeyRepo } from "../../../test/fakes/apiKeyRepo.js";
import { FixedClock } from "../../../test/fakes/clock.js";
import { createLogger } from "../../logger.js";
import { hashApiKey, issueApiKey } from "../../services/apiKeys.js";
import type { ApiKeyRecord } from "../../services/ports.js";
import { requireApiKey } from "./auth.js";
import { errorHandler } from "./error.js";
import { requestId } from "./requestId.js";

const SAME_MESSAGE = "Missing or invalid API key";

/** A protected route behind the real auth and error middleware. */
function setup(repo = new FakeApiKeyRepo()) {
  const lines: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  const clock = new FixedClock(minutesAfterT0(5));
  const app = express();
  app.use(requestId());
  app.get("/protected", requireApiKey({ apiKeyRepo: repo, clock, logger }), (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler(logger));
  return {
    app,
    repo,
    clock,
    logText: () => lines.join(""),
    logEntries: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

async function issued(repo: FakeApiKeyRepo) {
  return (await issueApiKey(repo, new FixedClock(T0), "ci")).key;
}

describe("requireApiKey", () => {
  it("lets a request with an active key through", async () => {
    const { app, repo } = setup();
    const key = await issued(repo);

    const res = await request(app).get("/protected").set("x-api-key", key);

    expect(res.status).toBe(200);
  });

  it.each([
    { name: "no key", header: undefined },
    { name: "an empty key", header: "" },
    { name: "a key that is not shaped like one", header: "not-a-key" },
    { name: "a key that is too short", header: `sw_${"A".repeat(42)}` },
    { name: "a well-formed key nobody issued", header: `sw_${"Z".repeat(43)}` },
  ])("answers 401 UNAUTHORIZED for $name", async ({ header }) => {
    const { app } = setup();
    const req = request(app).get("/protected");

    const res = await (header === undefined ? req : req.set("x-api-key", header));

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHORIZED");
  });

  it("answers 401 for a revoked key", async () => {
    const { app, repo } = setup();
    const key = await issued(repo);
    const [record] = repo.records;
    await repo.revoke(record?.id ?? "", T0);

    const res = await request(app).get("/protected").set("x-api-key", key);

    expect(res.status).toBe(401);
  });

  it("gives every failure the same message, so it reveals nothing about why", async () => {
    const { app, repo } = setup();
    const key = await issued(repo);
    await repo.revoke(repo.records[0]?.id ?? "", T0);

    const responses = await Promise.all([
      request(app).get("/protected"),
      request(app).get("/protected").set("x-api-key", "junk"),
      request(app)
        .get("/protected")
        .set("x-api-key", `sw_${"Z".repeat(43)}`),
      request(app).get("/protected").set("x-api-key", key),
    ]);

    expect(new Set(responses.map((r) => errorOf(r).message))).toEqual(new Set([SAME_MESSAGE]));
  });

  it("refuses a key whose stored hash does not match, even if the repository returns it", async () => {
    // Defence in depth: the comparison is made on the hashes themselves, in constant time.
    const repo = new FakeApiKeyRepo();
    const key = `sw_${"Q".repeat(43)}`;
    const wrong: ApiKeyRecord = {
      id: "1",
      label: "x",
      prefix: "sw_QQQQQ",
      keyHash: hashApiKey("some other key"),
      createdAt: T0,
    };
    repo.findActiveByHash = () => Promise.resolve(wrong);
    const { app } = setup(repo);

    const res = await request(app).get("/protected").set("x-api-key", key);

    expect(res.status).toBe(401);
  });

  it("records when the key was last used", async () => {
    const { app, repo, clock } = setup();
    const key = await issued(repo);

    await request(app).get("/protected").set("x-api-key", key);
    // The update is not awaited by the request; give the microtask queue a turn.
    await new Promise((resolve) => setImmediate(resolve));

    expect(repo.records[0]?.lastUsedAt).toEqual(clock.now());
  });

  describe("recording the last use", () => {
    const secondsBefore = (clock: FixedClock, seconds: number) =>
      new Date(clock.now().getTime() - seconds * 1000);
    const use = async (app: ReturnType<typeof setup>["app"], key: string) => {
      await request(app).get("/protected").set("x-api-key", key);
      await new Promise((resolve) => setImmediate(resolve));
    };

    it("writes it for a key that has never been used", async () => {
      const { app, repo } = setup();
      const key = await issued(repo);

      await use(app, key);

      expect(repo.touchCalls).toBe(1);
    });

    it("skips the write when the stored value is under 60 seconds old", async () => {
      const { app, repo, clock } = setup();
      const key = await issued(repo);
      const recent = secondsBefore(clock, 59);
      if (repo.records[0]) repo.records[0].lastUsedAt = recent;

      await use(app, key);

      expect(repo.touchCalls).toBe(0);
      expect(repo.records[0]?.lastUsedAt).toEqual(recent);
    });

    it("writes it again once the stored value is 60 seconds old", async () => {
      const { app, repo, clock } = setup();
      const key = await issued(repo);
      if (repo.records[0]) repo.records[0].lastUsedAt = secondsBefore(clock, 60);

      await use(app, key);

      expect(repo.touchCalls).toBe(1);
      expect(repo.records[0]?.lastUsedAt).toEqual(clock.now());
    });

    it("writes only once for a burst of requests, then again after the minute passes", async () => {
      const { app, repo, clock } = setup();
      const key = await issued(repo);

      await use(app, key);
      await use(app, key);
      await use(app, key);
      clock.set(new Date(clock.now().getTime() + 61_000));
      await use(app, key);

      expect(repo.touchCalls).toBe(2);
    });
  });

  it("still answers when recording the last use fails, and logs it without the key", async () => {
    const { app, repo, logText } = setup();
    const key = await issued(repo);
    repo.touchError = new Error("write failed");

    const res = await request(app).get("/protected").set("x-api-key", key);
    await new Promise((resolve) => setImmediate(resolve));

    expect(res.status).toBe(200);
    expect(logText()).toContain("write failed");
    expect(logText()).not.toContain(key);
  });

  it("answers 500, not 401, when the database lookup itself fails", async () => {
    const repo = new FakeApiKeyRepo();
    repo.findActiveByHash = () => Promise.reject(new Error("mongo down"));
    const { app } = setup(repo);

    const res = await request(app)
      .get("/protected")
      .set("x-api-key", `sw_${"A".repeat(43)}`);

    expect(res.status).toBe(500);
    expect(errorOf(res).code).toBe("INTERNAL");
  });

  it("never writes the key to the log, whether accepted or refused", async () => {
    const { app, repo, logText } = setup();
    const good = await issued(repo);
    const bad = `sw_${"Z".repeat(43)}`;

    await request(app).get("/protected").set("x-api-key", good);
    await request(app).get("/protected").set("x-api-key", bad);

    expect(logText()).not.toContain(good);
    expect(logText()).not.toContain(bad);
  });

  describe("when it refuses a request", () => {
    const WARN = 40;
    const refusals = (entries: Record<string, unknown>[]) =>
      entries.filter((entry) => entry.level === WARN);

    it("writes one warning with the request id and the key prefix, never the key", async () => {
      const { app, logEntries, logText } = setup();
      const bad = `sw_${"Z".repeat(43)}`;

      const res = await request(app).get("/protected").set("x-api-key", bad);

      const [entry, ...rest] = refusals(logEntries());
      expect(rest).toHaveLength(0);
      expect(entry).toMatchObject({ reqId: res.headers["x-request-id"], keyPrefix: "sw_ZZZZZ" });
      expect(logText()).not.toContain(bad);
    });

    it("names the prefix of a revoked key, so an operator can tell which one is still in use", async () => {
      const { app, repo, logEntries } = setup();
      const key = await issued(repo);
      await repo.revoke(repo.records[0]?.id ?? "", T0);

      await request(app).get("/protected").set("x-api-key", key);

      expect(refusals(logEntries())[0]).toMatchObject({ keyPrefix: key.slice(0, 8) });
    });

    it("writes a warning without a prefix when there is no key", async () => {
      const { app, logEntries } = setup();

      await request(app).get("/protected");

      const [entry] = refusals(logEntries());
      expect(entry).toBeDefined();
      expect(entry).not.toHaveProperty("keyPrefix");
    });

    it("echoes nothing of a value that is not shaped like one of our keys", async () => {
      const { app, logEntries, logText } = setup();
      const pasted = "hunter2-some-other-service-token";

      await request(app).get("/protected").set("x-api-key", pasted);

      expect(refusals(logEntries())).toHaveLength(1);
      expect(logText()).not.toContain("hunter2");
      expect(logText()).not.toContain(pasted.slice(0, 8));
    });

    it("writes no warning for an accepted key", async () => {
      const { app, repo, logEntries } = setup();
      const key = await issued(repo);

      await request(app).get("/protected").set("x-api-key", key);

      expect(refusals(logEntries())).toHaveLength(0);
    });
  });
});
