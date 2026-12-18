import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("GET /api/v1/health", () => {
  it("reports ok while the process is up", async () => {
    const res = await request(createApp()).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("answers unknown API routes with 404 rather than a stack trace", async () => {
    const res = await request(createApp()).get("/api/v1/nope");

    expect(res.status).toBe(404);
    expect(res.text).not.toMatch(/at .*\.(ts|js):\d+/);
  });
});
