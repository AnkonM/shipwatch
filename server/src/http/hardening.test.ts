import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { aConfig } from "../../test/builders.js";
import { buildTestApp } from "../../test/app.js";
import { errorOf } from "../../test/contract.js";

function clientDirWithPage(): string {
  const dir = mkdtempSync(join(tmpdir(), "client-"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>t</title>");
  return dir;
}

describe("security headers", () => {
  it("sends them on API responses", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/health");

    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["strict-transport-security"]).toBeDefined();
  });

  it("sends them on the client page", async () => {
    const res = await request(buildTestApp({ clientDir: clientDirWithPage() }).app).get("/");

    expect(res.status).toBe(200);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("does not announce Express", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/health");

    expect(res.headers["x-powered-by"]).toBeUndefined();
  });

  it("limits scripts, styles and fetches to this origin", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/health");
    const csp = String(res.headers["content-security-policy"]);

    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain("default-src 'self'");
  });

  it("does not force https, because compose serves plain http on localhost", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/health");

    expect(String(res.headers["content-security-policy"])).not.toContain(
      "upgrade-insecure-requests",
    );
  });
});

describe("rate limiting", () => {
  const limited = () => buildTestApp({ config: aConfig({ RATE_LIMIT_PER_MIN: "3" }) });

  it("answers the request over the limit with 429 in the standard error shape", async () => {
    const { app } = limited();
    for (let i = 0; i < 3; i++) await request(app).get("/api/v1/overview");

    const res = await request(app).get("/api/v1/overview");

    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("RATE_LIMITED");
  });

  it("never limits the health check", async () => {
    const { app } = limited();
    for (let i = 0; i < 6; i++) await request(app).get("/api/v1/health");

    expect((await request(app).get("/api/v1/health")).status).toBe(200);
  });

  it("never limits the readiness check", async () => {
    const { app } = limited();
    for (let i = 0; i < 6; i++) await request(app).get("/api/v1/ready");

    expect((await request(app).get("/api/v1/ready")).status).toBe(200);
  });

  it("does not count health checks against the budget of other routes", async () => {
    const { app } = limited();
    for (let i = 0; i < 6; i++) await request(app).get("/api/v1/health");

    expect((await request(app).get("/api/v1/overview")).status).not.toBe(429);
  });

  it("tells the caller its budget in RateLimit headers", async () => {
    const res = await request(limited().app).get("/api/v1/overview");

    expect(res.headers["ratelimit-limit"]).toBe("3");
  });

  it("does not count ingest against the budget of read routes", async () => {
    const { app } = limited();
    for (let i = 0; i < 6; i++) await request(app).post("/api/v1/deployments").send({});

    expect((await request(app).get("/api/v1/overview")).status).not.toBe(429);
  });

  it("throttles ingest requests that keep failing, so key guessing cannot be unlimited", async () => {
    const { app } = limited();
    for (let i = 0; i < 3; i++) await request(app).post("/api/v1/deployments").send({});

    const res = await request(app).post("/api/v1/deployments").send({});

    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("RATE_LIMITED");
  });

  it("still accepts a valid deploy from an address that has used up its failure budget", async () => {
    const t = limited();
    const key = await t.issueKey();
    for (let i = 0; i < 4; i++) await request(t.app).post("/api/v1/deployments").send({});

    const res = await request(t.app)
      .post("/api/v1/deployments")
      .set("x-api-key", key)
      .send({
        service: "api",
        repo: "acme/shop-api",
        environment: "dev",
        sha: "a".repeat(40),
        status: "success",
      });

    expect(res.status).toBe(201);
  });

  it("never throttles ingest requests that succeed", async () => {
    const t = limited();
    const key = await t.issueKey();
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(t.app)
        .post("/api/v1/deployments")
        .set("x-api-key", key)
        .send({
          service: "api",
          repo: "acme/shop-api",
          environment: "dev",
          sha: "a".repeat(40),
          status: "success",
          idempotencyKey: `run-${i}`,
        });
      statuses.push(res.status);
    }

    expect(statuses).toEqual([201, 201, 201, 201, 201, 201]);
  });

  it("does not limit the client page", async () => {
    const { app } = buildTestApp({
      config: aConfig({ RATE_LIMIT_PER_MIN: "1" }),
      clientDir: clientDirWithPage(),
    });
    for (let i = 0; i < 3; i++) await request(app).get("/");

    expect((await request(app).get("/")).status).toBe(200);
  });
});
