import { afterEach, describe, expect, it, vi } from "vitest";
import { getChanges, getLookup, getOverview, getServiceDetail, getTimeline } from "./endpoints.js";

function respondWith(body: unknown) {
  const fetchMock = vi.fn(() => Promise.resolve(Response.json(body)));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const calledUrl = (m: ReturnType<typeof respondWith>) => (m.mock.calls[0] as unknown[])[0];

afterEach(() => vi.unstubAllGlobals());

describe("endpoints", () => {
  it("getOverview parses the overview response", async () => {
    respondWith({ generatedAt: "2026-12-18T12:00:00.000Z", environments: ["dev"], services: [] });

    await expect(getOverview()).resolves.toMatchObject({ environments: ["dev"] });
  });

  it("getServiceDetail encodes the service name in the path", async () => {
    const m = respondWith({ name: "a/b", repo: "o/r", cells: [], promotions: [] });

    await getServiceDetail("a/b");

    expect(calledUrl(m)).toBe("/api/v1/services/a%2Fb");
  });

  it("getTimeline sends only the filters that are set", async () => {
    const m = respondWith({ entries: [], nextBefore: null });

    await getTimeline("api", { environment: "prod", before: "abc" });

    expect(calledUrl(m)).toBe("/api/v1/services/api/timeline?environment=prod&before=abc");
  });

  it("getTimeline without filters has no query string", async () => {
    const m = respondWith({ entries: [], nextBefore: null });

    await getTimeline("api", {});

    expect(calledUrl(m)).toBe("/api/v1/services/api/timeline");
  });

  it("getLookup sends a PR number", async () => {
    const m = respondWith({
      service: "api",
      target: { sha: "a", shortSha: "a" },
      state: "ok",
      environments: [],
    });

    await getLookup({ service: "api", pr: 12 });

    expect(calledUrl(m)).toBe("/api/v1/lookup?service=api&pr=12");
  });

  it("getLookup sends a sha", async () => {
    const m = respondWith({
      service: "api",
      target: { sha: "a", shortSha: "a" },
      state: "ok",
      environments: [],
    });

    await getLookup({ service: "api", sha: "abc1234" });

    expect(calledUrl(m)).toBe("/api/v1/lookup?service=api&sha=abc1234");
  });

  it("getChanges sends the time, window and optional filters", async () => {
    const m = respondWith({
      at: "2026-12-18T12:00:00.000Z",
      windowMinutes: 60,
      environment: "prod",
      suspects: [],
    });

    await getChanges({ at: "2026-12-18T12:00:00.000Z", windowMinutes: 60, service: "api" });

    expect(calledUrl(m)).toBe(
      "/api/v1/changes?at=2026-12-18T12%3A00%3A00.000Z&windowMinutes=60&service=api",
    );
  });
});

describe("endpoints without parameters", () => {
  it("getTimeline leaves an empty filter object out of the URL", async () => {
    const m = respondWith({ entries: [], nextBefore: null });

    await getTimeline("api", { environment: undefined });

    expect(calledUrl(m)).toBe("/api/v1/services/api/timeline");
  });
});
