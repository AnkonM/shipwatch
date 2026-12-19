import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import { describe, expect, it } from "vitest";
import { buildTestApp } from "../test/app.js";
import { ROUTE_SCHEMAS, contractAgent, mountedRoutes } from "../test/contract.js";

const docs = readFileSync(
  fileURLToPath(new URL("../../docs/03-data-model-and-api.md", import.meta.url)),
  "utf8",
);

/** `GET /overview`-style routes from the `###` headings of docs/03, without query strings. */
function documentedRoutes(): string[] {
  return docs
    .split("\n")
    .filter((line) => line.startsWith("### "))
    .flatMap((line) => [...line.matchAll(/\b(GET|POST) (\/[A-Za-z0-9/:_-]+)/g)])
    .map((m) => `${m[1]} ${m[2]}`)
    .filter((route) => !route.includes("/badge/")); // Should-tier, not built
}

describe("the response contract registry", () => {
  it("has a schema for every route the app mounts, and none for a route it does not", () => {
    const { app } = buildTestApp();

    expect(Object.keys(ROUTE_SCHEMAS).sort()).toEqual(mountedRoutes(app).sort());
  });

  it("covers every endpoint docs/03 documents, and documents every endpoint it covers", () => {
    expect(documentedRoutes().sort()).toEqual(Object.keys(ROUTE_SCHEMAS).sort());
  });

  it("sees the routes the app really has", () => {
    // A guard for the guard: if route discovery ever broke and found nothing, the first test
    // above would pass for the wrong reason.
    const routes = mountedRoutes(buildTestApp().app);

    expect(routes).toContain("POST /deployments");
    expect(routes).toContain("GET /services/:name/timeline");
    expect(routes.length).toBeGreaterThanOrEqual(8);
  });
});

describe("contractAgent", () => {
  /** A tiny app that answers each path with a body the test chooses. */
  function appAnswering(answers: Record<string, { status?: number; body: unknown }>) {
    const app = express();
    for (const [path, { status = 200, body }] of Object.entries(answers)) {
      app.get(path, (_req, res) => res.status(status).json(body));
    }
    return app;
  }

  it("lets a 2xx through when its body matches the route's schema", async () => {
    const app = appAnswering({ "/api/v1/health": { body: { status: "ok" } } });

    const res = await contractAgent(app).get("/api/v1/health");

    expect(res.body).toEqual({ status: "ok" });
  });

  it("fails a 2xx whose body does not match the route's schema", async () => {
    const app = appAnswering({ "/api/v1/health": { body: { status: "fine, thanks" } } });

    await expect(contractAgent(app).get("/api/v1/health")).rejects.toThrow();
  });

  it("fails a 2xx on a route nobody registered a schema for", async () => {
    const app = appAnswering({ "/api/v1/surprise": { body: { anything: true } } });

    await expect(contractAgent(app).get("/api/v1/surprise")).rejects.toThrow(
      /no registered contract.*GET \/surprise/i,
    );
  });

  it("treats the method as part of the route: a POST to a GET-only path has no schema", async () => {
    const app = express();
    app.post("/api/v1/overview", (_req, res) => res.json({ anything: true }));

    await expect(contractAgent(app).post("/api/v1/overview")).rejects.toThrow(
      /no registered contract/i,
    );
  });

  it("matches a route exactly, not just by its beginning", async () => {
    const app = appAnswering({ "/api/v1/health/extra": { body: { status: "ok" } } });

    await expect(contractAgent(app).get("/api/v1/health/extra")).rejects.toThrow(
      /no registered contract/i,
    );
  });

  it("does not look at error responses, which have their own schema in the error tests", async () => {
    const app = appAnswering({ "/api/v1/health": { status: 503, body: { whatever: 1 } } });

    const res = await contractAgent(app).get("/api/v1/health");

    expect(res.status).toBe(503);
  });

  it("matches a route with a parameter, ignoring the query string", async () => {
    const app = appAnswering({
      "/api/v1/services/:name/timeline": { body: { entries: [], nextBefore: null } },
    });

    const res = await contractAgent(app).get("/api/v1/services/api/timeline?limit=2");

    expect(res.body).toEqual({ entries: [], nextBefore: null });
  });

  it("still works when the request is built up with headers and a query before it is sent", async () => {
    const app = appAnswering({ "/api/v1/health": { body: { status: "ok" } } });

    const res = await contractAgent(app).get("/api/v1/health").set("x-test", "1").query({ a: 1 });

    expect(res.status).toBe(200);
  });
});
