import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../../test/app.js";
import { contractAgent } from "../../../test/contract.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("request ids", () => {
  it("generates an id when the caller sends none and returns it in x-request-id", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/health");

    expect(res.headers["x-request-id"]).toMatch(UUID);
  });

  it("gives each request its own id", async () => {
    const { app } = buildTestApp();

    const [a, b] = await Promise.all([
      contractAgent(app).get("/api/v1/health"),
      contractAgent(app).get("/api/v1/health"),
    ]);

    expect(a.headers["x-request-id"]).not.toBe(b.headers["x-request-id"]);
  });

  it.each(["ci-run-8123", "a.b_c-D9", "x".repeat(128)])("echoes the caller's id %#", async (id) => {
    const res = await contractAgent(buildTestApp().app)
      .get("/api/v1/health")
      .set("x-request-id", id);

    expect(res.headers["x-request-id"]).toBe(id);
  });

  it.each([
    { name: "has spaces", id: "two words" },
    { name: "has markup", id: "<script>" },
    { name: "has a quote", id: 'a"b' },
    { name: "is longer than 128 characters", id: "x".repeat(129) },
    { name: "is empty", id: "" },
  ])("replaces a caller id that $name, so it cannot be used to forge log lines", async ({ id }) => {
    const res = await contractAgent(buildTestApp().app)
      .get("/api/v1/health")
      .set("x-request-id", id);

    expect(res.headers["x-request-id"]).toMatch(UUID);
  });

  it("puts the same id on the request's log line", async () => {
    const { app, logEntries } = buildTestApp();

    const res = await contractAgent(app).get("/api/v1/health").set("x-request-id", "trace-me");
    const logged = logEntries().find((entry) => entry.reqId === "trace-me");

    expect(res.headers["x-request-id"]).toBe("trace-me");
    expect(logged).toBeDefined();
  });
});
