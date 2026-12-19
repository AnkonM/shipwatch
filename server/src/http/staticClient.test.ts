import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../../test/app.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "shipwatch-client-"));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><title>Shipwatch</title>");
  writeFileSync(join(dir, "assets", "app-3f2a9c1b.js"), "console.log('hi')");
  writeFileSync(join(dir, "favicon.svg"), "<svg/>");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("serving the built client", () => {
  it("serves index.html at the root", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/");

    expect(res.status).toBe(200);
    expect(res.text).toContain("<title>Shipwatch</title>");
  });

  it.each(["/services/api", "/changes", "/some/deep/link"])(
    "returns index.html for the client route %s so a reload works",
    async (path) => {
      const res = await request(buildTestApp({ clientDir: dir }).app).get(path);

      expect(res.status).toBe(200);
      expect(res.text).toContain("<title>Shipwatch</title>");
    },
  );

  it("serves a built asset with its own content", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/assets/app-3f2a9c1b.js");

    expect(res.status).toBe(200);
    expect(res.text).toBe("console.log('hi')");
  });

  it("caches hashed assets for a year", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/assets/app-3f2a9c1b.js");

    expect(res.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  });

  it("does not mark a file outside /assets as immutable, because its name has no hash", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/favicon.svg");

    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-cache");
  });

  it.each(["/services/my.service", "/services/auth.v2"])(
    "returns index.html for %s, because service names may contain dots",
    async (path) => {
      const res = await request(buildTestApp({ clientDir: dir }).app).get(path);

      expect(res.status).toBe(200);
      expect(res.text).toContain("<title>Shipwatch</title>");
    },
  );

  it.each(["/", "/services/api"])("never caches the page itself at %s", async (path) => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get(path);

    expect(res.headers["cache-control"]).toBe("no-cache");
  });

  it("keeps the JSON 404 for an unknown API route", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/api/v1/nope");

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: { code: "NOT_FOUND" } });
  });

  it("does not answer an unknown path under /api with the page", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/api/other");

    expect(res.status).toBe(404);
    expect(res.text).not.toContain("<title>Shipwatch</title>");
  });

  it("does not turn a missing asset into the page", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).get("/assets/missing.js");

    expect(res.status).toBe(404);
  });

  it("does not answer a POST with the page", async () => {
    const res = await request(buildTestApp({ clientDir: dir }).app).post("/services/api");

    expect(res.status).toBe(404);
  });

  it("skips serving when the build folder is missing, as in dev", async () => {
    const res = await request(buildTestApp({ clientDir: join(dir, "absent") }).app).get("/");

    expect(res.status).toBe(404);
  });

  it("skips serving when no folder is configured", async () => {
    const res = await request(buildTestApp().app).get("/");

    expect(res.status).toBe(404);
  });
});
