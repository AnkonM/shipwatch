import { LookupResponseSchema } from "@shipwatch/shared";
import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../../test/app.js";
import { aCompare, aDeployment, daysAfterT0, sha } from "../../../test/builders.js";
import { contractAgent, errorOf, expectContract } from "../../../test/contract.js";
import {
  GitHubNotFoundError,
  GitHubUnavailableError,
  type PullRequestInfo,
} from "../../services/ports.js";

const URL = "/api/v1/lookup";
const REPO = "acme/shop-api";
const TARGET = sha("target");
const DEV = sha("dev");

const mergedPr: PullRequestInfo = {
  number: 123,
  title: "Fix retry loop",
  state: "closed",
  merged: true,
  mergeCommitSha: TARGET,
  headSha: sha("head"),
};

async function withDev() {
  const t = buildTestApp();
  await t.deploymentsRepo.insert(
    aDeployment({ environment: "dev", sha: DEV, deployedAt: daysAfterT0(-1) }),
  );
  t.github.whenPullRequest(REPO, 123, mergedPr);
  t.github.whenCompare(REPO, TARGET, DEV, aCompare({ status: "ahead" }));
  return t;
}

describe("GET /lookup", () => {
  it("answers 'is my PR live?' in the documented shape, with no key", async () => {
    const t = await withDev();

    const res = await contractAgent(t.app).get(URL).query({ service: "api", pr: 123 });

    expect(res.status).toBe(200);
    const body = expectContract(LookupResponseSchema, res.body);
    expect(body.state).toBe("ok");
    expect(body.environments[0]).toEqual({ environment: "dev", deployedSha: DEV, contained: true });
    expect(body.environments[2]).toMatchObject({ environment: "prod", reason: "no_deploy" });
  });

  it("answers by a short commit sha, and takes the service in any case", async () => {
    const t = await withDev();
    t.github.whenResolve(REPO, "abcdef1", TARGET);

    const res = await contractAgent(t.app).get(URL).query({ service: "API", sha: "abcdef1" });

    expect(res.status).toBe(200);
    expect(expectContract(LookupResponseSchema, res.body).target.sha).toBe(TARGET);
  });

  it("answers 200 not_merged for a PR that is not merged", async () => {
    const t = await withDev();
    t.github.whenPullRequest(REPO, 5, {
      ...mergedPr,
      number: 5,
      state: "open",
      merged: false,
      mergeCommitSha: null,
    });

    const res = await contractAgent(t.app).get(URL).query({ service: "api", pr: 5 });

    expect(res.status).toBe(200);
    expect(expectContract(LookupResponseSchema, res.body)).toMatchObject({
      state: "not_merged",
      environments: [],
    });
  });

  it("stays 200 when one environment cannot be compared", async () => {
    const t = await withDev();
    t.github.whenCompare(REPO, TARGET, DEV, new GitHubUnavailableError());

    const res = await contractAgent(t.app).get(URL).query({ service: "api", pr: 123 });

    expect(res.status).toBe(200);
    expect(expectContract(LookupResponseSchema, res.body).environments[0]).toMatchObject({
      contained: null,
      reason: "unavailable",
    });
  });

  it.each([
    { name: "a service nobody reported", query: { service: "ghost", pr: 1 } },
    { name: "a PR GitHub does not have", query: { service: "api", pr: 999 } },
    { name: "a commit GitHub does not have", query: { service: "api", sha: "abcdef9" } },
  ])("answers 404 NOT_FOUND for $name", async ({ query }) => {
    const t = await withDev();
    t.github.whenPullRequest(REPO, 999, new GitHubNotFoundError());
    t.github.whenResolve(REPO, "abcdef9", new GitHubNotFoundError());

    const res = await contractAgent(t.app).get(URL).query(query);

    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("NOT_FOUND");
  });

  it("answers 502 UPSTREAM_ERROR when GitHub is down and the PR must be looked up", async () => {
    const t = await withDev();
    t.github.failEverything(new GitHubUnavailableError());

    const res = await contractAgent(t.app).get(URL).query({ service: "api", pr: 123 });

    expect(res.status).toBe(502);
    expect(errorOf(res).code).toBe("UPSTREAM_ERROR");
  });

  it("answers 502 when GitHub says a PR is merged but gives no merge commit", async () => {
    const t = await withDev();
    t.github.whenPullRequest(REPO, 7, { ...mergedPr, number: 7, mergeCommitSha: null });

    const res = await contractAgent(t.app).get(URL).query({ service: "api", pr: 7 });

    expect(res.status).toBe(502);
    expect(errorOf(res).code).toBe("UPSTREAM_ERROR");
  });

  it.each([
    { name: "neither pr nor sha", query: "service=api", path: "pr" },
    { name: "both pr and sha", query: "service=api&pr=1&sha=abcdef1", path: "pr" },
    { name: "a PR number of 0", query: "service=api&pr=0", path: "pr" },
    { name: "a PR number that is not a number", query: "service=api&pr=abc", path: "pr" },
    { name: "a PR number over 999999999", query: "service=api&pr=1000000000", path: "pr" },
    { name: "a sha under 7 characters", query: "service=api&sha=abcdef", path: "sha" },
    { name: "a sha that is not hex", query: "service=api&sha=zzzzzzzz", path: "sha" },
    { name: "a sha over 40 characters", query: `service=api&sha=${"a".repeat(41)}`, path: "sha" },
    { name: "no service", query: "pr=1", path: "service" },
    { name: "a service that cannot exist", query: "service=-bad&pr=1", path: "service" },
    { name: "a query field nobody defined", query: "service=api&pr=1&colour=red", path: "colour" },
  ])("answers 400 for $name", async ({ query, path }) => {
    const t = await withDev();

    const res = await contractAgent(t.app).get(`${URL}?${query}`);

    expect(res.status).toBe(400);
    expect(errorOf(res).details?.map((d) => d.path)).toContain(path);
  });
});
