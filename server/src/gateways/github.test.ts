import { describe, expect, it } from "vitest";
import {
  aCompareBody,
  fixture,
  scriptedFetch,
  type Fixture,
  type Step,
} from "../../test/githubFixtures.js";
import {
  GitHubError,
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
} from "../services/ports.js";
import { createGitHubGateway } from "./github.js";

const REPO = "AnkonM/shipwatch";
const BASE = "b2e7a4397873698b5e6407b7a3608fd9b3154899";
const HEAD = "c86329757fe143aaf78ba56d079c8a5fe09d419b";
const TOKEN = "ghp_SECRET_TOKEN_VALUE_1234567890";

function setup(steps: Step[], options: { token?: string; timeoutMs?: number } = {}) {
  const { fetch, requests } = scriptedFetch(...steps);
  const timeouts: number[] = [];
  const gateway = createGitHubGateway({
    fetch,
    // Records the budget it was asked for, and hands back a signal that is never aborted.
    timeoutSignal: (ms) => {
      timeouts.push(ms);
      return new AbortController().signal;
    },
    ...options,
  });
  return { gateway, requests, timeouts };
}

const reply = (
  status: number,
  body: unknown = {},
  headers: Record<string, string> = {},
): Fixture => ({
  status,
  headers: { "content-type": "application/json; charset=utf-8", ...headers },
  body,
});

describe("compare: reading GitHub's answer", () => {
  it("asks for the three-dot range between the two full SHAs", async () => {
    const { gateway, requests } = setup([fixture("compare-ahead")]);

    await gateway.compare(REPO, BASE, HEAD);

    expect(requests).toHaveLength(1);
    expect(new URL(requests[0]?.url ?? "").pathname).toBe(
      `/repos/AnkonM/shipwatch/compare/${BASE}...${HEAD}`,
    );
  });

  it("maps an ahead response, oldest commit first, keeping only the first line of each message", async () => {
    const { gateway } = setup([fixture("compare-ahead")]);

    const result = await gateway.compare(REPO, BASE, HEAD);

    expect(result).toMatchObject({ status: "ahead", aheadBy: 26, behindBy: 0, totalCommits: 26 });
    expect(result.commits).toHaveLength(26);
    expect(result.commits[0]).toEqual({
      sha: "a9db938b9b73d146998371416c248455463ae1be",
      message: "feat(server): add POST /deployments with validation and idempotency",
      author: "Ankon Mukherjee",
      date: "2026-12-19T11:53:43Z",
      url: "https://github.com/AnkonM/shipwatch/commit/a9db938b9b73d146998371416c248455463ae1be",
    });
  });

  it.each([
    { name: "compare-identical", status: "identical", aheadBy: 0, behindBy: 0, listed: 0 },
    { name: "compare-behind", status: "behind", aheadBy: 0, behindBy: 26, listed: 0 },
    { name: "compare-diverged", status: "diverged", aheadBy: 1, behindBy: 5, listed: 1 },
  ])("maps a $status response", async ({ name, status, aheadBy, behindBy, listed }) => {
    const { gateway } = setup([fixture(name)]);

    const result = await gateway.compare(REPO, BASE, HEAD);

    expect(result.status).toBe(status);
    expect([result.aheadBy, result.behindBy, result.commits.length]).toEqual([
      aheadBy,
      behindBy,
      listed,
    ]);
  });

  it("keeps the real total when GitHub lists fewer commits than the range holds", async () => {
    const body = aCompareBody(250, 300);
    const { gateway } = setup([reply(200, body)]);

    const result = await gateway.compare(REPO, BASE, HEAD);

    expect(result.commits).toHaveLength(250);
    expect(result.totalCommits).toBe(300);
  });

  it("cuts a very long first line to 200 characters", async () => {
    const body = aCompareBody(1);
    body.commits[0]!.commit.message = `${"x".repeat(300)}\n\nbody`;
    const { gateway } = setup([reply(200, body)]);

    const result = await gateway.compare(REPO, BASE, HEAD);

    expect(result.commits[0]?.message).toBe("x".repeat(200));
  });

  it.each([
    { name: "a branch name", value: "main" },
    { name: "a short sha", value: "abc1234" },
    { name: "an empty string", value: "" },
    { name: "40 characters that are not hex", value: "g".repeat(40) },
  ])("refuses $name as a base, before making any request", async ({ value }) => {
    const { gateway, requests } = setup([fixture("compare-ahead")]);

    await expect(gateway.compare(REPO, value, HEAD)).rejects.toThrow(/40-character/);
    await expect(gateway.compare(REPO, HEAD, value)).rejects.toThrow(/40-character/);
    expect(requests).toHaveLength(0);
  });
});

describe("failures", () => {
  it("maps a 404 to GitHubNotFoundError and does not retry", async () => {
    const { gateway, requests } = setup([fixture("error-404")]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubNotFoundError);
    expect(requests).toHaveLength(1);
  });

  it("maps a 403 with the rate-limit headers to GitHubRateLimitError and does not retry", async () => {
    const { gateway, requests } = setup([fixture("error-403-ratelimit")]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubRateLimitError);
    expect(requests).toHaveLength(1);
  });

  it("maps a 429 to GitHubRateLimitError", async () => {
    const { gateway } = setup([
      reply(429, { message: "Too many requests" }, { "retry-after": "30" }),
    ]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubRateLimitError);
  });

  it("treats a 403 without rate-limit headers (no access) as unavailable, not as a rate limit", async () => {
    const { gateway } = setup([reply(403, { message: "Resource not accessible" })]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubUnavailableError);
  });

  it("retries a 5xx once and returns the second answer", async () => {
    const { gateway, requests } = setup([fixture("error-500"), fixture("compare-ahead")]);

    const result = await gateway.compare(REPO, BASE, HEAD);

    expect(result.status).toBe("ahead");
    expect(requests).toHaveLength(2);
  });

  it("gives up with GitHubUnavailableError after the one retry also fails", async () => {
    const { gateway, requests } = setup([fixture("error-500"), fixture("error-500")]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubUnavailableError);
    expect(requests).toHaveLength(2);
  });

  it("maps what the retry returns, so a 404 after a 5xx is still not-found", async () => {
    const { gateway } = setup([fixture("error-500"), fixture("error-404")]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubNotFoundError);
  });

  it("treats a network failure as unavailable, after one retry", async () => {
    const down = new TypeError("fetch failed");
    const { gateway, requests } = setup([down, down]);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubUnavailableError);
    expect(requests).toHaveLength(2);
  });

  it("treats a timeout as unavailable and does not retry it", async () => {
    const { fetch, requests } = scriptedFetch("hang");
    const gateway = createGitHubGateway({ fetch, timeoutSignal: () => AbortSignal.abort() });

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubUnavailableError);
    expect(requests).toHaveLength(1);
  });

  it("does not retry a real AbortSignal.timeout, which Octokit reports as a status-500 error", async () => {
    // Production uses AbortSignal.timeout, whose error is named TimeoutError, not AbortError.
    const { fetch, requests } = scriptedFetch("hang", "hang");
    const gateway = createGitHubGateway({ fetch, timeoutMs: 1 });

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubUnavailableError);
    expect(requests).toHaveLength(1);
  });

  it("allows 5 seconds per request by default, or the configured time", async () => {
    const byDefault = setup([fixture("compare-ahead")]);
    const custom = setup([fixture("compare-ahead")], { timeoutMs: 1234 });

    await byDefault.gateway.compare(REPO, BASE, HEAD);
    await custom.gateway.compare(REPO, BASE, HEAD);

    expect(byDefault.timeouts).toEqual([5000]);
    expect(custom.timeouts).toEqual([1234]);
  });

  it("makes every GitHub failure a GitHubError, so callers can catch one type", () => {
    for (const E of [GitHubNotFoundError, GitHubRateLimitError, GitHubUnavailableError]) {
      expect(new E()).toBeInstanceOf(GitHubError);
    }
  });

  it("never lets the token into an error message, its JSON or its stack", async () => {
    const { gateway } = setup([fixture("error-500"), fixture("error-500")], { token: TOKEN });

    const error = await gateway.compare(REPO, BASE, HEAD).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(GitHubUnavailableError);
    const e = error as Error;
    expect(e.message).not.toContain(TOKEN);
    expect(e.stack ?? "").not.toContain(TOKEN);
    expect(JSON.stringify(e, Object.getOwnPropertyNames(e))).not.toContain(TOKEN);
    expect(e).not.toHaveProperty("cause");
  });
});

describe("authentication header", () => {
  it("sends the token when one is configured", async () => {
    const { gateway, requests } = setup([fixture("compare-ahead")], { token: TOKEN });

    await gateway.compare(REPO, BASE, HEAD);

    expect(requests[0]?.headers.get("authorization")).toContain(TOKEN);
  });

  it("sends none when there is no token", async () => {
    const { gateway, requests } = setup([fixture("compare-ahead")]);

    await gateway.compare(REPO, BASE, HEAD);

    expect(requests[0]?.headers.has("authorization")).toBe(false);
  });
});

describe("getPullRequest", () => {
  it("maps a merged pull request, with its merge commit and head", async () => {
    const { gateway, requests } = setup([fixture("pull-merged")]);

    const pr = await gateway.getPullRequest(REPO, 77);

    expect(new URL(requests[0]?.url ?? "").pathname).toBe("/repos/AnkonM/shipwatch/pulls/77");
    expect(pr).toEqual({
      number: 77,
      title: "docs: record the Use 4 review of #71 and #72",
      state: "closed",
      merged: true,
      mergeCommitSha: "c86329757fe143aaf78ba56d079c8a5fe09d419b",
      headSha: "9775249c0e8cad32846737dc60c6af7c9b5b528d",
    });
  });

  it("maps an open pull request, which has no merge commit", async () => {
    const { gateway } = setup([fixture("pull-open")]);

    const pr = await gateway.getPullRequest(REPO, 77);

    expect(pr).toMatchObject({ state: "open", merged: false, mergeCommitSha: null });
  });

  it("maps a missing pull request to GitHubNotFoundError", async () => {
    const { gateway } = setup([fixture("error-404")]);

    await expect(gateway.getPullRequest(REPO, 99999)).rejects.toBeInstanceOf(GitHubNotFoundError);
  });

  it("retries a 5xx once, like every other call", async () => {
    const { gateway, requests } = setup([fixture("error-500"), fixture("pull-merged")]);

    await gateway.getPullRequest(REPO, 77);

    expect(requests).toHaveLength(2);
  });
});

describe("resolveSha", () => {
  it("turns a short sha into the full one", async () => {
    const { gateway, requests } = setup([fixture("commit-resolve")]);

    const full = await gateway.resolveSha(REPO, "c863297");

    expect(new URL(requests[0]?.url ?? "").pathname).toBe(
      "/repos/AnkonM/shipwatch/commits/c863297",
    );
    expect(full).toBe("c86329757fe143aaf78ba56d079c8a5fe09d419b");
  });

  it.each([
    { name: "404", file: "error-404" },
    { name: "422 (GitHub's answer for an unknown sha)", file: "error-422-unknown-sha" },
  ])("maps a $name to GitHubNotFoundError", async ({ file }) => {
    const { gateway } = setup([fixture(file)]);

    await expect(gateway.resolveSha(REPO, "abcdef1")).rejects.toBeInstanceOf(GitHubNotFoundError);
  });

  it("refuses a ref that is not 7 to 40 hex characters, before any request", async () => {
    const { gateway, requests } = setup([fixture("commit-resolve")]);

    await expect(gateway.resolveSha(REPO, "main")).rejects.toThrow(/7 to 40/);
    expect(requests).toHaveLength(0);
  });
});

describe("logging a failure", () => {
  function logged(steps: Step[], token?: string) {
    const lines: Record<string, unknown>[] = [];
    const { fetch } = scriptedFetch(...steps);
    const gateway = createGitHubGateway({
      fetch,
      token,
      logger: { warn: (fields, message) => void lines.push({ ...fields, message }) },
    });
    return { gateway, lines };
  }

  it("records the HTTP status of a refusal, so a bad token is not mistaken for an outage", async () => {
    const { gateway, lines } = logged([reply(401, { message: "Bad credentials" })], TOKEN);

    await expect(gateway.compare(REPO, BASE, HEAD)).rejects.toBeInstanceOf(GitHubUnavailableError);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      operation: "compare",
      status: 401,
      error: "GitHubUnavailableError",
    });
    expect(JSON.stringify(lines)).not.toContain(TOKEN);
  });

  it("records a rate limit, and a network failure without a status", async () => {
    const limited = logged([fixture("error-403-ratelimit")]);
    await limited.gateway.compare(REPO, BASE, HEAD).catch(() => undefined);
    const down = new TypeError("fetch failed");
    const offline = logged([down, down]);
    await offline.gateway.getPullRequest(REPO, 1).catch(() => undefined);

    expect(limited.lines[0]).toMatchObject({ status: 403, error: "GitHubRateLimitError" });
    expect(offline.lines[0]).toMatchObject({
      operation: "getPullRequest",
      error: "GitHubUnavailableError",
    });
  });

  it("stays quiet for not-found, which is an ordinary answer", async () => {
    const { gateway, lines } = logged([fixture("error-404")]);

    await gateway.compare(REPO, BASE, HEAD).catch(() => undefined);

    expect(lines).toEqual([]);
  });
});

describe("listCommits", () => {
  it("asks for the newest commits, as many as the limit", async () => {
    const { gateway, requests } = setup([fixture("commits-list")]);

    await gateway.listCommits(REPO, 30);

    const url = new URL(requests[0]?.url ?? "");
    expect(url.pathname).toBe("/repos/AnkonM/shipwatch/commits");
    expect(url.searchParams.get("per_page")).toBe("30");
  });

  it("maps each commit like a compare does, newest first", async () => {
    const { gateway } = setup([fixture("commits-list")]);
    const body = fixture("commits-list").body as { sha: string }[];

    const commits = await gateway.listCommits(REPO, 30);

    expect(commits).toHaveLength(30);
    expect(commits.map((c) => c.sha)).toEqual(body.map((c) => c.sha));
    expect(commits[0]).toMatchObject({
      sha: body[0]?.sha,
      message: "Merge pull request #78 from AnkonM/feat/m3-github-gateway-cache",
      author: "Ankon Mukherjee",
    });
    expect(commits.every((c) => !c.message.includes("\n"))).toBe(true);
  });

  it.each([0, -1, 101, 1.5, Number.NaN])(
    "refuses a limit of %s, before any request",
    async (limit) => {
      const { gateway, requests } = setup([fixture("commits-list")]);

      await expect(gateway.listCommits(REPO, limit)).rejects.toThrow(/1 to 100/);
      expect(requests).toHaveLength(0);
    },
  );

  it("maps a missing repository to GitHubNotFoundError", async () => {
    const { gateway } = setup([fixture("error-404")]);

    await expect(gateway.listCommits(REPO, 10)).rejects.toBeInstanceOf(GitHubNotFoundError);
  });

  it("retries a 5xx once, like every other call", async () => {
    const { gateway, requests } = setup([fixture("error-500"), fixture("commits-list")]);

    await gateway.listCommits(REPO, 30);

    expect(requests).toHaveLength(2);
  });
});
