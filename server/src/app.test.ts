import { ErrorResponseSchema, HealthResponseSchema, ReadyResponseSchema } from "@shipwatch/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { errorOf } from "../test/contract.js";
import { buildTestApp } from "../test/app.js";

describe("GET /api/v1/health", () => {
  it("reports ok while the process is up", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(HealthResponseSchema.parse(res.body)).toEqual({ status: "ok" });
  });

  it("stays ok while the database is down, because liveness is not readiness", async () => {
    const { app, deploymentsRepo } = buildTestApp();
    deploymentsRepo.pingError = new Error("mongo down");

    const res = await request(app).get("/api/v1/health");

    expect(res.status).toBe(200);
  });
});

describe("GET /api/v1/ready", () => {
  it("reports ok while the database answers", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/ready");

    expect(res.status).toBe(200);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({ status: "ok" });
  });

  it("answers 503 naming mongo when the ping fails", async () => {
    const { app, deploymentsRepo } = buildTestApp();
    deploymentsRepo.pingError = new Error("connect ECONNREFUSED 10.0.0.5:27017");

    const res = await request(app).get("/api/v1/ready");

    expect(res.status).toBe(503);
    expect(ReadyResponseSchema.parse(res.body)).toEqual({ status: "unavailable", check: "mongo" });
  });

  it("does not leak the connection error to the caller", async () => {
    const { app, deploymentsRepo } = buildTestApp();
    deploymentsRepo.pingError = new Error("connect ECONNREFUSED 10.0.0.5:27017");

    const res = await request(app).get("/api/v1/ready");

    expect(res.text).not.toContain("10.0.0.5");
  });

  it("logs why it is not ready", async () => {
    const { app, deploymentsRepo, logText } = buildTestApp();
    deploymentsRepo.pingError = new Error("connect ECONNREFUSED 10.0.0.5:27017");

    await request(app).get("/api/v1/ready");

    expect(logText()).toContain("ECONNREFUSED");
  });
});

describe("the API 404", () => {
  it("uses the standard error shape", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/nope");

    expect(res.status).toBe(404);
    expect(ErrorResponseSchema.safeParse(res.body).success).toBe(true);
  });
});

describe("request body handling on the whole app", () => {
  it("answers malformed JSON with 400 before any route sees it", async () => {
    const res = await request(buildTestApp().app)
      .post("/api/v1/anything")
      .set("content-type", "application/json")
      .send("{broken");

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
  });

  it("answers a body over 100 kB with 413", async () => {
    const res = await request(buildTestApp().app)
      .post("/api/v1/anything")
      .set("content-type", "application/json")
      .send(JSON.stringify({ filler: "x".repeat(101 * 1024) }));

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("accepts a body just under 100 kB", async () => {
    const res = await request(buildTestApp().app)
      .post("/api/v1/anything")
      .set("content-type", "application/json")
      .send(JSON.stringify({ filler: "x".repeat(90 * 1024) }));

    expect(res.status).toBe(404);
  });
});
