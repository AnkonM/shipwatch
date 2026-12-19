import { OverviewResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../../test/app.js";
import { aCompare, aDeployment, daysAfterT0, sha } from "../../../test/builders.js";
import { contractAgent, errorOf, expectContract } from "../../../test/contract.js";
import { GitHubUnavailableError } from "../../services/ports.js";

const URL = "/api/v1/overview";
const DEV = sha("dev");
const STAGING = sha("staging");

async function twoEnvironments() {
  const t = buildTestApp();
  await t.deploymentsRepo.insert(
    aDeployment({ environment: "dev", sha: DEV, deployedAt: daysAfterT0(-1) }),
  );
  await t.deploymentsRepo.insert(
    aDeployment({ environment: "staging", sha: STAGING, deployedAt: daysAfterT0(-1) }),
  );
  return t;
}

describe("GET /overview", () => {
  it("needs no API key and answers an empty system with no services", async () => {
    const res = await contractAgent(buildTestApp().app).get(URL);

    expect(res.status).toBe(200);
    const body = expectContract(OverviewResponseSchema, res.body);
    expect(body.services).toEqual([]);
    expect(body.environments).toEqual(["dev", "staging", "prod"]);
  });

  it("shows what is waiting between environments, in the documented shape", async () => {
    const t = await twoEnvironments();
    t.github.whenCompare("acme/shop-api", STAGING, DEV, aCompare({ aheadBy: 4 }));

    const res = await contractAgent(t.app).get(URL);

    expect(res.status).toBe(200);
    const body = expectContract(OverviewResponseSchema, res.body);
    expect(body.services[0]?.promotions[0]).toEqual({
      from: "dev",
      to: "staging",
      diff: { state: "ahead", aheadBy: 4, level: "ok", truncated: false },
    });
  });

  it("answers 200 with the pair unavailable when GitHub is down, never an error", async () => {
    const t = await twoEnvironments();
    t.github.failEverything(new GitHubUnavailableError());

    const res = await contractAgent(t.app).get(URL);

    expect(res.status).toBe(200);
    const body = expectContract(OverviewResponseSchema, res.body);
    expect(body.services[0]?.promotions[0]?.diff).toEqual({ state: "unavailable", level: "none" });
    expect(body.services[0]?.cells[0]?.live?.sha).toBe(DEV);
  });

  it("answers 200 even when the compare cache is broken as well", async () => {
    const t = await twoEnvironments();
    t.compareCache.getError = new Error("mongo down");
    t.compareCache.putError = new Error("mongo down");
    t.github.whenCompare("acme/shop-api", STAGING, DEV, aCompare({ aheadBy: 1 }));

    const res = await contractAgent(t.app).get(URL);

    expect(res.status).toBe(200);
    expect(
      expectContract(OverviewResponseSchema, res.body).services[0]?.promotions[0]?.diff.state,
    ).toBe("ahead");
  });

  it("logs an unexpected comparing error at error level with the request's id", async () => {
    const t = await twoEnvironments();
    t.github.whenCompare("acme/shop-api", STAGING, DEV, new Error("a bug nobody planned for"));

    const res = await contractAgent(t.app).get(URL);

    expect(res.status).toBe(200);
    const entry = t.logEntries().find((e) => e.level === 50);
    expect(entry).toMatchObject({ reqId: res.headers["x-request-id"] });
    expect(JSON.stringify(entry)).toContain("a bug nobody planned for");
  });

  it("answers 500 in the standard shape when the database itself cannot be read", async () => {
    const t = buildTestApp();
    t.deploymentsRepo.listServices = () => Promise.reject(new Error("mongo down"));

    const res = await contractAgent(t.app).get(URL);

    expect(res.status).toBe(500);
    expect(errorOf(res).code).toBe("INTERNAL");
    expect(JSON.stringify(res.body)).not.toContain("mongo down");
  });
});
