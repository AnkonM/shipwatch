import { describe, expect, it } from "vitest";
import { aCommit, aCompare, sha } from "../../test/builders.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { createLogger } from "../logger.js";
import { createCompareService } from "./compare.js";
import { GitHubNotFoundError, GitHubRateLimitError, GitHubUnavailableError } from "./ports.js";

const REPO = "acme/shop-api";
const BASE = sha("a");
const HEAD = sha("b");

function setup() {
  const github = new FakeGitHub();
  const cache = new InMemoryCompareCache();
  const lines: string[] = [];
  const logger = createLogger("info", { write: (line: string) => void lines.push(line) });
  const service = createCompareService({ gateway: github, cache, logger });
  return {
    github,
    cache,
    service,
    logText: () => lines.join(""),
  };
}

describe("CompareService", () => {
  it("asks GitHub on a miss, returns the answer and remembers it", async () => {
    const { service, github, cache } = setup();
    const answer = aCompare({ status: "ahead", aheadBy: 3, totalCommits: 3 });
    github.whenCompare(REPO, BASE, HEAD, answer);

    const result = await service.compare(REPO, BASE, HEAD);

    expect(result).toEqual(answer);
    expect(github.calls.compare).toEqual([{ repo: REPO, base: BASE, head: HEAD }]);
    expect(cache.entries.get(`${REPO}|${BASE}|${HEAD}`)).toEqual(answer);
  });

  it("answers a repeat from the cache without calling GitHub", async () => {
    const { service, github } = setup();
    github.whenCompare(REPO, BASE, HEAD, aCompare());

    await service.compare(REPO, BASE, HEAD);
    await service.compare(REPO, BASE, HEAD);

    expect(github.calls.compare).toHaveLength(1);
  });

  it("keeps a different pair, repo or direction separate", async () => {
    const { service, github } = setup();
    for (const [repo, base, head] of [
      [REPO, BASE, HEAD],
      [REPO, HEAD, BASE],
      [REPO, BASE, sha("c")],
      ["acme/other", BASE, HEAD],
    ] as const) {
      github.whenCompare(repo, base, head, aCompare());
      await service.compare(repo, base, head);
    }

    expect(github.calls.compare).toHaveLength(4);
  });

  it.each([
    { name: "not found", error: new GitHubNotFoundError() },
    { name: "rate limited", error: new GitHubRateLimitError() },
    { name: "unavailable", error: new GitHubUnavailableError() },
  ])("passes a $name failure through and does not cache it", async ({ error }) => {
    const { service, github, cache } = setup();
    github.whenCompare(REPO, BASE, HEAD, error);

    await expect(service.compare(REPO, BASE, HEAD)).rejects.toBe(error);
    expect(cache.entries.size).toBe(0);

    github.whenCompare(REPO, BASE, HEAD, aCompare());
    await expect(service.compare(REPO, BASE, HEAD)).resolves.toBeDefined();
    expect(github.calls.compare).toHaveLength(2);
  });

  it("makes one GitHub call when the same pair is asked for at the same moment", async () => {
    const { service, github } = setup();
    github.whenCompare(REPO, BASE, HEAD, aCompare({ aheadBy: 5 }));

    const results = await Promise.all([
      service.compare(REPO, BASE, HEAD),
      service.compare(REPO, BASE, HEAD),
      service.compare(REPO, BASE, HEAD),
    ]);

    expect(github.calls.compare).toHaveLength(1);
    expect(results.map((r) => r.aheadBy)).toEqual([5, 5, 5]);
  });

  it("gives every simultaneous caller the same failure, from one GitHub call", async () => {
    const { service, github } = setup();
    github.whenCompare(REPO, BASE, HEAD, new GitHubUnavailableError());

    const outcomes = await Promise.allSettled([
      service.compare(REPO, BASE, HEAD),
      service.compare(REPO, BASE, HEAD),
    ]);

    expect(outcomes.map((o) => o.status)).toEqual(["rejected", "rejected"]);
    expect(github.calls.compare).toHaveLength(1);
  });

  it("does not remember a failure as in flight, so a later call asks again", async () => {
    const { service, github } = setup();
    github.whenCompare(REPO, BASE, HEAD, new GitHubUnavailableError());
    await service.compare(REPO, BASE, HEAD).catch(() => undefined);

    github.whenCompare(REPO, BASE, HEAD, aCompare());
    await service.compare(REPO, BASE, HEAD);

    expect(github.calls.compare).toHaveLength(2);
  });

  it("treats a cache that cannot be read as a miss, and says so in the log", async () => {
    const { service, github, cache, logText } = setup();
    cache.getError = new Error("mongo down");
    github.whenCompare(REPO, BASE, HEAD, aCompare({ aheadBy: 2 }));

    const result = await service.compare(REPO, BASE, HEAD);

    expect(result.aheadBy).toBe(2);
    expect(logText()).toContain("mongo down");
  });

  it("still answers when the cache cannot be written, and says so in the log", async () => {
    const { service, github, cache, logText } = setup();
    cache.putError = new Error("disk full");
    github.whenCompare(REPO, BASE, HEAD, aCompare({ aheadBy: 4 }));

    const result = await service.compare(REPO, BASE, HEAD);

    expect(result.aheadBy).toBe(4);
    expect(logText()).toContain("disk full");
  });

  it("stores a truncated result as GitHub gave it, so the truncation survives the cache", async () => {
    const { service, github } = setup();
    const commits = Array.from({ length: 250 }, (_, i) => aCommit({ sha: sha(String(i % 10)) }));
    const truncated = aCompare({ aheadBy: 300, totalCommits: 300, commits });
    github.whenCompare(REPO, BASE, HEAD, truncated);

    await service.compare(REPO, BASE, HEAD);
    const again = await service.compare(REPO, BASE, HEAD);

    expect(again.commits).toHaveLength(250);
    expect(again.totalCommits).toBe(300);
    expect(github.calls.compare).toHaveLength(1);
  });
});
