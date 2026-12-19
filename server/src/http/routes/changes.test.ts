import { ChangesResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../../test/app.js";
import { T0, aCompare, aDeployment, minutesAfterT0, sha } from "../../../test/builders.js";
import { contractAgent, errorOf, expectContract } from "../../../test/contract.js";
import { GitHubUnavailableError } from "../../services/ports.js";

const URL = "/api/v1/changes";
// The test app's clock stands at T0, so "now" is T0.
const AT = T0.toISOString();

async function withDeploys() {
  const t = buildTestApp();
  await t.deploymentsRepo.insert(
    aDeployment({ environment: "prod", sha: sha("old"), deployedAt: minutesAfterT0(-24 * 60) }),
  );
  await t.deploymentsRepo.insert(
    aDeployment({
      environment: "prod",
      sha: sha("new"),
      version: "v2",
      deployedAt: minutesAfterT0(-12),
    }),
  );
  t.github.whenCompare("acme/shop-api", sha("old"), sha("new"), aCompare({ aheadBy: 4 }));
  return t;
}

describe("GET /changes", () => {
  it("lists the likely suspects before a time, with no key, in the documented shape", async () => {
    const t = await withDeploys();

    const res = await contractAgent(t.app).get(URL).query({ at: AT });

    expect(res.status).toBe(200);
    const body = expectContract(ChangesResponseSchema, res.body);
    expect(body).toMatchObject({ at: AT, windowMinutes: 120, environment: "prod" });
    expect(body.suspects[0]).toMatchObject({
      rank: 1,
      sha: sha("new"),
      commitCount: 4,
      minutesBefore: 12,
    });
  });

  it("takes a time written with an offset, and echoes it as UTC", async () => {
    const t = await withDeploys();

    const res = await contractAgent(t.app).get(URL).query({ at: "2026-12-18T10:00:00+01:00" });

    expect(expectContract(ChangesResponseSchema, res.body).at).toBe("2026-12-18T09:00:00.000Z");
  });

  it("narrows to an environment and a window, and boosts a service", async () => {
    const t = await withDeploys();
    await t.deploymentsRepo.insert(
      aDeployment({ environment: "staging", sha: sha("stg"), deployedAt: minutesAfterT0(-5) }),
    );

    const res = await contractAgent(t.app)
      .get(URL)
      .query({ at: AT, environment: "staging", windowMinutes: 10, service: "api" });

    const body = expectContract(ChangesResponseSchema, res.body);
    expect(body).toMatchObject({ environment: "staging", windowMinutes: 10 });
    expect(body.suspects.map((s) => s.sha)).toEqual([sha("stg")]);
  });

  it("still answers 200, with no commit counts, when GitHub is down", async () => {
    const t = await withDeploys();
    t.github.failEverything(new GitHubUnavailableError());

    const res = await contractAgent(t.app).get(URL).query({ at: AT });

    expect(res.status).toBe(200);
    expect(expectContract(ChangesResponseSchema, res.body).suspects[0]?.commitCount).toBeNull();
  });

  it.each([1, 1440])("accepts a window of %i minutes", async (windowMinutes) => {
    const res = await contractAgent(buildTestApp().app).get(URL).query({ at: AT, windowMinutes });

    expect(res.status).toBe(200);
  });

  it("answers 400 on `at` for a time in the future", async () => {
    const res = await contractAgent(buildTestApp().app)
      .get(URL)
      .query({ at: minutesAfterT0(1).toISOString() });

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ path: "at", message: "must not be in the future" }]);
  });

  it.each([
    { name: "no time", query: "", path: "at" },
    { name: "a time that is not a time", query: "at=yesterday", path: "at" },
    { name: "a date without a time", query: "at=2026-12-18", path: "at" },
    { name: "a window of 0", query: `at=${AT}&windowMinutes=0`, path: "windowMinutes" },
    { name: "a window over 1440", query: `at=${AT}&windowMinutes=1441`, path: "windowMinutes" },
    {
      name: "a window that is not a number",
      query: `at=${AT}&windowMinutes=abc`,
      path: "windowMinutes",
    },
    {
      name: "an environment that cannot exist",
      query: `at=${AT}&environment=BAD!`,
      path: "environment",
    },
    { name: "a service that cannot exist", query: `at=${AT}&service=-bad`, path: "service" },
    { name: "a query field nobody defined", query: `at=${AT}&colour=red`, path: "colour" },
  ])("answers 400 for $name", async ({ query, path }) => {
    const res = await contractAgent(buildTestApp().app).get(`${URL}?${query}`);

    expect(res.status).toBe(400);
    expect(errorOf(res).details?.map((d) => d.path)).toContain(path);
  });
});
