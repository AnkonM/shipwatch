import { ErrorResponseSchema } from "@shipwatch/shared";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorOf } from "../../../test/contract.js";
import { buildTestApp } from "../../../test/app.js";
import { createLogger } from "../../logger.js";
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  UpstreamError,
  ValidationError,
} from "../../errors.js";
import { errorHandler } from "./error.js";
import { requestId } from "./requestId.js";

/** An app whose only route throws what the test gives it, behind the real error handler. */
function appThatThrows(failure: () => unknown, logLines: string[] = []) {
  const logger = createLogger("info", { write: (line: string) => void logLines.push(line) });
  const app = express();
  app.use(requestId());
  app.use(express.json({ limit: "1kb" }));
  app.post("/boom", () => {
    throw failure();
  });
  app.use(errorHandler(logger));
  return app;
}

describe("error handler: known errors", () => {
  it.each([
    { error: new ValidationError("Invalid request"), status: 400, code: "VALIDATION_ERROR" },
    { error: new UnauthorizedError(), status: 401, code: "UNAUTHORIZED" },
    { error: new NotFoundError("Unknown service"), status: 404, code: "NOT_FOUND" },
    { error: new ConflictError("Repo differs"), status: 409, code: "CONFLICT" },
    { error: new UpstreamError(), status: 502, code: "UPSTREAM_ERROR" },
  ])("answers $code with HTTP $status", async ({ error, status, code }) => {
    const res = await request(appThatThrows(() => error)).post("/boom");

    expect(res.status).toBe(status);
    expect(errorOf(res).code).toBe(code);
    expect(ErrorResponseSchema.safeParse(res.body).success).toBe(true);
  });

  it("keeps the message the error was created with", async () => {
    const res = await request(appThatThrows(() => new NotFoundError("Unknown service"))).post(
      "/boom",
    );

    expect(errorOf(res).message).toBe("Unknown service");
  });

  it("returns validation details with the failing path", async () => {
    const details = [{ path: "sha", message: "must be 40 hex characters" }];

    const res = await request(
      appThatThrows(() => new ValidationError("Invalid request", details)),
    ).post("/boom");

    expect(errorOf(res).details).toEqual(details);
  });

  it("turns a zod failure into a 400 with one detail per bad field", async () => {
    const schema = z.object({ sha: z.string().length(40), nested: z.object({ n: z.number() }) });
    const failure = () => schema.parse({ sha: "abc", nested: { n: "x" } });

    const res = await request(appThatThrows(failure)).post("/boom");

    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
    const paths = (errorOf(res).details ?? []).map((d) => d.path).sort();
    expect(paths).toEqual(["nested.n", "sha"]);
  });
});

describe("error handler: request body problems", () => {
  it("answers malformed JSON with a 400 in the standard shape", async () => {
    const res = await request(appThatThrows(() => new Error("unreachable")))
      .post("/boom")
      .set("content-type", "application/json")
      .send('{"service": ');

    expect(res.status).toBe(400);
    expect(ErrorResponseSchema.safeParse(res.body).success).toBe(true);
    expect(errorOf(res).code).toBe("VALIDATION_ERROR");
  });

  it("tells the caller the body is not valid JSON", async () => {
    const res = await request(appThatThrows(() => new Error("unreachable")))
      .post("/boom")
      .set("content-type", "application/json")
      .send('{"service": ');

    expect(errorOf(res).message).toBe("Request body is not valid JSON");
  });

  it("answers a body over the limit with 413", async () => {
    const res = await request(appThatThrows(() => new Error("unreachable")))
      .post("/boom")
      .set("content-type", "application/json")
      .send(JSON.stringify({ filler: "x".repeat(2_000) }));

    expect(res.status).toBe(413);
    expect(errorOf(res).code).toBe("PAYLOAD_TOO_LARGE");
  });
});

describe("error handler: unexpected errors", () => {
  const secret = "connect ECONNREFUSED mongodb://admin:hunter2@db.internal:27017";

  it("answers 500 INTERNAL with a generic message", async () => {
    const res = await request(appThatThrows(() => new Error(secret))).post("/boom");

    expect(res.status).toBe(500);
    expect(errorOf(res)).toEqual({ code: "INTERNAL", message: "Internal server error" });
  });

  it("never puts the internal message or a stack trace in the response", async () => {
    const res = await request(appThatThrows(() => new Error(secret))).post("/boom");

    expect(res.text).not.toContain("hunter2");
    expect(res.text).not.toMatch(/at .*\.(ts|js):\d+/);
  });

  it("keeps the details in the log, with the request id, for whoever investigates", async () => {
    const lines: string[] = [];

    const res = await request(appThatThrows(() => new Error(secret), lines))
      .post("/boom")
      .set("x-request-id", "find-me");

    expect(res.status).toBe(500);
    const entry = lines
      .map((l) => JSON.parse(l) as Record<string, unknown>)
      .find((e) => e.reqId === "find-me");
    expect(entry).toMatchObject({ level: 50 });
    expect(JSON.stringify(entry)).toContain("ECONNREFUSED");
  });

  it("treats a thrown non-error value as an internal error too", async () => {
    const res = await request(appThatThrows(() => "just a string")).post("/boom");

    expect(res.status).toBe(500);
    expect(errorOf(res).code).toBe("INTERNAL");
  });
});

describe("unknown routes", () => {
  it("answer 404 NOT_FOUND in the standard shape, without a stack trace", async () => {
    const res = await request(buildTestApp().app).get("/api/v1/nope");

    expect(res.status).toBe(404);
    expect(ErrorResponseSchema.safeParse(res.body).success).toBe(true);
    expect(errorOf(res).code).toBe("NOT_FOUND");
    expect(res.text).not.toMatch(/at .*\.(ts|js):\d+/);
  });
});
