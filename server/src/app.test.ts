import { ErrorResponseSchema, HealthResponseSchema, ReadyResponseSchema } from "@shipwatch/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { contractAgent, errorOf } from "../test/contract.js";
import { buildTestApp } from "../test/app.js";

describe("GET /api/v1/health", () => {
  it("reports ok while the process is up", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(HealthResponseSchema.parse(res.body)).toEqual({ status: "ok" });
  });

  it("stays ok while the database is down, because liveness is not readiness", async () => {
    const { app, deploymentsRepo } = buildTestApp();
    deploymentsRepo.pingError = new Error("mongo down");

    const res = await contractAgent(app).get("/api/v1/health");

    expect(res.status).toBe(200);
  });
});

describe("GET /api/v1/ready", () => {
  it("reports ok while the database answers", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/ready");

    expect(res.status).toBe(200);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({ status: "ok" });
  });

  it("answers 503 naming mongo when the ping fails", async () => {
    const { app, deploymentsRepo } = buildTestApp();
    deploymentsRepo.pingError = new Error("connect ECONNREFUSED 10.0.0.5:27017");

    const res = await contractAgent(app).get("/api/v1/ready");

    expect(res.status).toBe(503);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({ status: "unavailable", check: "mongo" });
  });

  it("does not leak the connection error to the caller", async () => {
    const { app, deploymentsRepo } = buildTestApp();
    deploymentsRepo.pingError = new Error("connect ECONNREFUSED 10.0.0.5:27017");

    const res = await contractAgent(app).get("/api/v1/ready");

    expect(res.text).not.toContain("10.0.0.5");
  });

  it("logs why it is not ready", async () => {
    const { app, deploymentsRepo, logText } = buildTestApp();
    deploymentsRepo.pingError = new Error("connect ECONNREFUSED 10.0.0.5:27017");

    await contractAgent(app).get("/api/v1/ready");

    expect(logText()).toContain("ECONNREFUSED");
  });
});

describe("the API 404", () => {
  it("uses the standard error shape", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/nope");

    expect(res.status).toBe(404);
    expect(ErrorResponseSchema.safeParse(res.body).success).toBe(true);
  });
});

describe("a path that is not valid percent-encoding", () => {
  it("answers 400 in the standard shape, not 500", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/services/%E0%A4%A");

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
  });

  it("is not logged as an unhandled error", async () => {
    const t = buildTestApp();
    await request(t.app).get("/api/v1/services/%E0%A4%A");

    expect(t.logText()).not.toContain("unhandled error");
  });
});

describe("request body handling on the ingest route", () => {
  const URL = "/api/v1/deployments";
  const hugeBody = JSON.stringify({ filler: "x".repeat(101 * 1024) });

  // Authentication comes first, so a caller without a key cannot make the server read or judge a body.
  it("answers 401, not 413, for a body over 100 kB with no key", async () => {
    const res = await contractAgent(buildTestApp().app)
      .post(URL)
      .set("content-type", "application/json")
      .send(hugeBody);

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHORIZED");
  });

  it("answers 401, not 400, for malformed JSON with no key", async () => {
    const res = await contractAgent(buildTestApp().app)
      .post(URL)
      .set("content-type", "application/json")
      .send("{broken");

    expect(res.status).toBe(401);
    expect(errorOf(res).code).toBe("UNAUTHORIZED");
  });

  it("answers 401 for a huge body with a key nobody issued", async () => {
    const res = await contractAgent(buildTestApp().app)
      .post(URL)
      .set("x-api-key", `sw_${"Z".repeat(43)}`)
      .set("content-type", "application/json")
      .send(hugeBody);

    expect(res.status).toBe(401);
  });

  it("answers malformed JSON with 400 when the key is valid", async () => {
    const t = buildTestApp();
    const res = await contractAgent(t.app)
      .post(URL)
      .set("x-api-key", await t.issueKey())
      .set("content-type", "application/json")
      .send("{broken");

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
  });

  it("answers a body over 100 kB with 413 when the key is valid", async () => {
    const t = buildTestApp();
    const res = await contractAgent(t.app)
      .post(URL)
      .set("x-api-key", await t.issueKey())
      .set("content-type", "application/json")
      .send(hugeBody);

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("reads a body just under 100 kB and judges its fields instead", async () => {
    const t = buildTestApp();
    const res = await contractAgent(t.app)
      .post(URL)
      .set("x-api-key", await t.issueKey())
      .set("content-type", "application/json")
      .send(JSON.stringify({ filler: "x".repeat(90 * 1024) }));

    expect(res.status).toBe(400);
    expect(errorOf(res).message).toBe("Invalid request");
  });
});
