import { describe, expect, it } from "vitest";
import { aCompare, sha } from "../../test/builders.js";
import { InMemoryCompareCache } from "../../test/fakes/compareCache.js";
import { FakeGitHub } from "../../test/fakes/githubGateway.js";
import { createLogger } from "../logger.js";
import { createCompareService } from "./compare.js";
import { GitHubRateLimitError } from "./ports.js";
import { compareOrDegrade } from "./safeCompare.js";

const REPO = "acme/shop-api";
const BASE = sha("a");
const HEAD = sha("b");

function setup() {
  const github = new FakeGitHub();
  const lines: string[] = [];
  const log = createLogger("info", { write: (line: string) => void lines.push(line) });
  const compare = createCompareService({
    gateway: github,
    cache: new InMemoryCompareCache(),
    logger: log,
  });
  const run = (expired: Promise<void> = new Promise(() => {})) =>
    compareOrDegrade({
      compare,
      repo: REPO,
      base: BASE,
      head: HEAD,
      expired,
      log,
      context: { service: "api" },
    });
  const entries = () =>
    lines.map((l) => JSON.parse(l) as { level: number; msg: string; service?: string });
  return { github, run, entries };
}

describe("compareOrDegrade", () => {
  it("returns the result of a compare that works", async () => {
    const { github, run } = setup();
    const answer = aCompare({ aheadBy: 4 });
    github.whenCompare(REPO, BASE, HEAD, answer);

    expect(await run()).toEqual({ ok: true, result: answer });
  });

  it("degrades, without logging an error, when GitHub is the problem", async () => {
    const { github, run, entries } = setup();
    github.whenCompare(REPO, BASE, HEAD, new GitHubRateLimitError());

    expect(await run()).toEqual({ ok: false });
    expect(entries().filter((e) => e.level >= 50)).toHaveLength(0);
  });

  it("degrades and logs an error, with the caller's context, for anything else", async () => {
    const { github, run, entries } = setup();
    github.whenCompare(REPO, BASE, HEAD, new Error("nobody planned for this"));

    expect(await run()).toEqual({ ok: false });
    const [entry, ...rest] = entries().filter((e) => e.level >= 50);
    expect(rest).toHaveLength(0);
    expect(entry).toMatchObject({ service: "api" });
    expect(JSON.stringify(entry)).toContain("nobody planned for this");
  });

  it("degrades, with a warning, when the time budget ends first", async () => {
    const { github, run, entries } = setup();
    github.whenCompare(REPO, BASE, HEAD, new Promise(() => {}));

    expect(await run(Promise.resolve())).toEqual({ ok: false });
    expect(entries().some((e) => e.level === 40 && /time budget/.test(e.msg))).toBe(true);
  });

  it("never rejects, even for an error that is not an Error", async () => {
    const { github, run } = setup();
    // Deliberately not an Error: this is the case the test is about.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    const notAnError = Promise.reject("just a string");
    github.whenCompare(REPO, BASE, HEAD, notAnError);

    await expect(run()).resolves.toEqual({ ok: false });
  });
});
