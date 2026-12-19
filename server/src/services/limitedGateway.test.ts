import { describe, expect, it } from "vitest";
import { aCompare } from "../../test/builders.js";
import type { CompareResult } from "../domain/types.js";
import { limitGateway } from "./limitedGateway.js";
import { GitHubUnavailableError, type GitHubGateway, type PullRequestInfo } from "./ports.js";

const A = "a".repeat(40);
const B = "b".repeat(40);

interface Pending {
  resolve(value: CompareResult): void;
  reject(error: Error): void;
}

/** A gateway whose calls stay in flight until the test settles them, counting how many overlap. */
function slowGateway() {
  let inFlight = 0;
  let peak = 0;
  const pending: Pending[] = [];
  const started: string[] = [];
  const gateway: GitHubGateway = {
    compare(_repo, base) {
      started.push(base);
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      return new Promise<CompareResult>((resolve, reject) => {
        pending.push({
          resolve: (value) => {
            inFlight -= 1;
            resolve(value);
          },
          reject: (error) => {
            inFlight -= 1;
            reject(error);
          },
        });
      });
    },
    getPullRequest: () => Promise.reject(new Error("not used")),
    resolveSha: () => Promise.resolve("c".repeat(40)),
    listCommits: () => Promise.resolve([]),
  };
  return { gateway, pending, started, inFlight: () => inFlight, peak: () => peak };
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

describe("limitGateway", () => {
  it("runs at most 4 calls at once and starts the rest as slots free up", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 4);

    const calls = Array.from({ length: 10 }, (_, i) =>
      limited.compare("o/r", `${i}`.padStart(40, "0"), B),
    );
    await turn();
    expect(slow.inFlight()).toBe(4);

    while (slow.pending.length > 0) {
      slow.pending.shift()?.resolve(aCompare());
      await turn();
    }
    await Promise.all(calls);

    expect(slow.peak()).toBe(4);
    expect(slow.started).toHaveLength(10);
  });

  it("starts a new call at once after earlier calls have finished, however many there were", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 2);
    const first = [limited.compare("o/r", A, B), limited.compare("o/r", B, A)];
    await turn();
    for (const call of slow.pending.splice(0)) call.resolve(aCompare());
    await Promise.all(first);

    void limited.compare("o/r", A, B);
    await turn();

    expect(slow.inFlight()).toBe(1);
  });

  it("starts waiting calls in the order they were made", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 1);

    const calls = ["1", "2", "3"].map((n) => limited.compare("o/r", n.padStart(40, "0"), B));
    for (let i = 0; i < 3; i++) {
      await turn();
      slow.pending.shift()?.resolve(aCompare());
    }
    await Promise.all(calls);

    expect(slow.started.map((s) => s.slice(-1))).toEqual(["1", "2", "3"]);
  });

  it("honours a different limit", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 2);

    void [1, 2, 3, 4, 5].map((n) => limited.compare("o/r", String(n).padStart(40, "0"), B));
    await turn();

    expect(slow.inFlight()).toBe(2);
  });

  it("hands back each caller's own result", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 4);

    const first = limited.compare("o/r", A, B);
    const second = limited.compare("o/r", B, A);
    await turn();
    slow.pending[1]?.resolve(aCompare({ aheadBy: 7 }));
    slow.pending[0]?.resolve(aCompare({ aheadBy: 3 }));

    expect((await first).aheadBy).toBe(3);
    expect((await second).aheadBy).toBe(7);
  });

  it("passes a failure through and frees the slot, so waiting calls still run", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 1);

    const failing = limited.compare("o/r", A, B);
    const waiting = limited.compare("o/r", B, A);
    await turn();
    slow.pending[0]?.reject(new GitHubUnavailableError());
    await expect(failing).rejects.toBeInstanceOf(GitHubUnavailableError);
    await turn();
    slow.pending[1]?.resolve(aCompare());

    await expect(waiting).resolves.toBeDefined();
  });

  it("frees the slot when the wrapped gateway throws instead of returning a promise", async () => {
    const slow = slowGateway();
    let first = true;
    const gateway: GitHubGateway = {
      ...slow.gateway,
      compare: (repo, base, head) => {
        if (first) {
          first = false;
          throw new Error("broke before returning a promise");
        }
        return slow.gateway.compare(repo, base, head);
      },
    };
    const limited = limitGateway(gateway, 1);

    await expect(limited.compare("o/r", A, B)).rejects.toThrow(/broke/);
    void limited.compare("o/r", B, A);
    await turn();

    expect(slow.inFlight()).toBe(1);
  });

  it("limits every kind of call together, not each method on its own", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 1);

    const compare = limited.compare("o/r", A, B);
    const resolve = limited.resolveSha("o/r", "abcdef1");
    let resolved = false;
    void resolve.then(() => (resolved = true));
    await turn();

    expect(resolved).toBe(false);
    slow.pending[0]?.resolve(aCompare());
    await compare;
    expect(await resolve).toBe("c".repeat(40));
  });

  it("passes commit listings through, and counts them against the limit too", async () => {
    const slow = slowGateway();
    const limited = limitGateway(slow.gateway, 1);

    const compare = limited.compare("o/r", A, B);
    let listed = false;
    void limited.listCommits("o/r", 5).then(() => (listed = true));
    await turn();

    expect(listed).toBe(false);
    slow.pending[0]?.resolve(aCompare());
    await compare;
    await turn();
    expect(listed).toBe(true);
  });

  it("passes pull request lookups through", async () => {
    const pr: PullRequestInfo = {
      number: 1,
      title: "t",
      state: "open",
      merged: false,
      mergeCommitSha: null,
      headSha: A,
    };
    const gateway = { ...slowGateway().gateway, getPullRequest: () => Promise.resolve(pr) };

    await expect(limitGateway(gateway, 4).getPullRequest("o/r", 1)).resolves.toEqual(pr);
  });
});
