import { ServiceDetailResponseSchema, TimelineResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../../test/app.js";
import { aCompare, aDeployment, daysAfterT0, sha } from "../../../test/builders.js";
import { contractAgent, errorOf, expectContract } from "../../../test/contract.js";
import { encodeCursor } from "../cursor.js";
import { GitHubUnavailableError } from "../../services/ports.js";

const DEV = sha("dev");
const STAGING = sha("staging");

async function withService(events = 1) {
  const t = buildTestApp();
  for (let i = 0; i < events; i++) {
    await t.deploymentsRepo.insert(
      aDeployment({ environment: "dev", sha: sha(`s${i}`), deployedAt: daysAfterT0(-1 - i / 100) }),
    );
  }
  return t;
}

describe("GET /services/:name", () => {
  it("shows a service's cells and pending commits in the documented shape", async () => {
    const t = buildTestApp();
    await t.deploymentsRepo.insert(
      aDeployment({ environment: "dev", sha: DEV, deployedAt: daysAfterT0(-1) }),
    );
    await t.deploymentsRepo.insert(
      aDeployment({ environment: "staging", sha: STAGING, deployedAt: daysAfterT0(-1) }),
    );
    t.github.whenCompare("acme/shop-api", STAGING, DEV, aCompare({ aheadBy: 1 }));

    const res = await contractAgent(t.app).get("/api/v1/services/api");

    expect(res.status).toBe(200);
    const body = expectContract(ServiceDetailResponseSchema, res.body);
    expect(body.name).toBe("api");
    expect(body.promotions[0]?.commits).toHaveLength(1);
  });

  it("finds a service whatever case the name is written in", async () => {
    const res = await contractAgent((await withService()).app).get("/api/v1/services/API");

    expect(res.status).toBe(200);
  });

  it("answers 404 in the standard shape for a service nobody ever reported", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/services/ghost");

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("NOT_FOUND");
  });

  it("answers 400 for a name that cannot be a service", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/services/-bad");

    expect(res.status).toBe(400);
    expect(errorOf(res).details?.map((d) => d.path)).toEqual(["name"]);
  });

  it("still answers 200 when GitHub is down", async () => {
    const t = await withService();
    await t.deploymentsRepo.insert(
      aDeployment({ environment: "staging", sha: STAGING, deployedAt: daysAfterT0(-1) }),
    );
    t.github.failEverything(new GitHubUnavailableError());

    const res = await contractAgent(t.app).get("/api/v1/services/api");

    expect(res.status).toBe(200);
    expect(expectContract(ServiceDetailResponseSchema, res.body).promotions[0]?.diff.state).toBe(
      "unavailable",
    );
  });
});

describe("GET /services/:name/timeline", () => {
  const URL = "/api/v1/services/api/timeline";

  it("lists 50 entries by default, newest first, with a cursor for the rest", async () => {
    const t = await withService(60);

    const res = await contractAgent(t.app).get(URL);

    expect(res.status).toBe(200);
    const body = expectContract(TimelineResponseSchema, res.body);
    expect(body.entries).toHaveLength(50);
    expect(body.nextBefore).not.toBeNull();
    const times = body.entries.map((e) => e.deployedAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it("returns only as many entries as the limit asks for, and a cursor for the rest", async () => {
    const t = await withService(5);

    const res = await contractAgent(t.app).get(URL).query({ limit: 2 });

    const body = expectContract(TimelineResponseSchema, res.body);
    expect(body.entries).toHaveLength(2);
    expect(body.nextBefore).not.toBeNull();
  });

  it("pages through every entry exactly once and ends with a null cursor", async () => {
    const t = await withService(7);
    const seen: string[] = [];
    let before: string | null = null;
    for (let guard = 0; guard < 10; guard++) {
      const res = await contractAgent(t.app)
        .get(URL)
        .query({ limit: 3, ...(before && { before }) });
      const body = expectContract(TimelineResponseSchema, res.body);
      seen.push(...body.entries.map((e) => e.id));
      before = body.nextBefore;
      if (before === null) break;
    }

    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });

  it("filters by environment", async () => {
    const t = await withService(2);
    await t.deploymentsRepo.insert(
      aDeployment({ environment: "prod", sha: sha("p"), deployedAt: daysAfterT0(-1) }),
    );

    const res = await contractAgent(t.app).get(URL).query({ environment: "prod" });

    const body = expectContract(TimelineResponseSchema, res.body);
    expect(body.entries.map((e) => e.environment)).toEqual(["prod"]);
  });

  it("is empty, not an error, after the oldest entry", async () => {
    const t = await withService(2);
    const before = encodeCursor({ deployedAt: daysAfterT0(-30), id: "000000" });

    const res = await contractAgent(t.app).get(URL).query({ before });

    expect(expectContract(TimelineResponseSchema, res.body)).toEqual({
      entries: [],
      nextBefore: null,
    });
  });

  it("answers 404 for an unknown service", async () => {
    const res = await contractAgent(buildTestApp().app).get("/api/v1/services/ghost/timeline");

    expect(res.status).toBe(404);
  });

  it.each([
    { name: "a limit of 0", query: "limit=0", path: "limit" },
    { name: "a limit over 200", query: "limit=201", path: "limit" },
    { name: "a limit that is not a number", query: "limit=abc", path: "limit" },
    { name: "an environment that cannot exist", query: "environment=BAD!", path: "environment" },
    { name: "a query field nobody defined", query: "colour=red", path: "colour" },
  ])("answers 400 for $name", async ({ query, path }) => {
    const t = await withService();

    const res = await contractAgent(t.app).get(`${URL}?${query}`);

    expect(res.status).toBe(400);
    expect(errorOf(res).details?.map((d) => d.path)).toContain(path);
  });

  it("answers 400 on `before` for a cursor we did not make", async () => {
    const t = await withService();

    const res = await contractAgent(t.app).get(`${URL}?before=garbage`);

    expect(res.status).toBe(400);
    expect(errorOf(res).details).toEqual([{ path: "before", message: "is not a valid cursor" }]);
  });

  it("accepts a limit of 200", async () => {
    const res = await contractAgent((await withService()).app).get(`${URL}?limit=200`);

    expect(res.status).toBe(200);
  });
});
