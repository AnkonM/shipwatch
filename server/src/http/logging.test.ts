import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../test/app.js";
import { contractAgent } from "../../test/contract.js";

const API_KEY = "sw_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

describe("request logging", () => {
  it("never writes an x-api-key value to the log", async () => {
    const { app, logText } = buildTestApp();

    await contractAgent(app).get("/api/v1/health").set("x-api-key", API_KEY);

    expect(logText()).not.toContain(API_KEY);
    expect(logText()).toContain("[Redacted]");
  });

  it("does not log the key on an error response either", async () => {
    const { app, logText } = buildTestApp();

    await contractAgent(app)
      .post("/api/v1/anything")
      .set("x-api-key", API_KEY)
      .set("content-type", "application/json")
      .send("{broken");

    expect(logText()).not.toContain(API_KEY);
  });

  it("redacts the authorization and cookie headers too", async () => {
    const { app, logText } = buildTestApp();

    await contractAgent(app)
      .get("/api/v1/health")
      .set("authorization", "Bearer top-secret-token")
      .set("cookie", "session=top-secret-cookie");

    expect(logText()).not.toContain("top-secret-token");
    expect(logText()).not.toContain("top-secret-cookie");
  });

  it("logs the method, path, status and request id of each request", async () => {
    const { app, logEntries } = buildTestApp();

    await contractAgent(app).get("/api/v1/health").set("x-request-id", "check-fields");
    const entry = logEntries().find((e) => e.reqId === "check-fields");

    expect(entry).toMatchObject({
      req: { method: "GET", url: "/api/v1/health" },
      res: { statusCode: 200 },
    });
  });
});
