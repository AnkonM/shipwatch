import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** A recorded GitHub response (see server/test/fixtures/github/README.md for which are real). */
export interface Fixture {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  /** Present only on hand-written fixtures, and says why. */
  synthetic?: string;
}

export function fixture(name: string): Fixture {
  const path = fileURLToPath(new URL(`./fixtures/github/${name}.json`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8")) as Fixture;
}

/** What a scripted fetch does for one request: answer, fail, or never answer until aborted. */
export type Step = Fixture | Error | "hang";

export interface RecordedRequest {
  url: string;
  headers: Headers;
}

/**
 * A `fetch` that plays the given steps in order and records every request, so adapter tests need
 * no network and no timers. Running out of steps fails loudly instead of answering something.
 */
export function scriptedFetch(...steps: Step[]) {
  const requests: RecordedRequest[] = [];
  const queue = [...steps];
  const fakeFetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    requests.push({
      url: input instanceof Request ? input.url : input.toString(),
      headers: new Headers(init?.headers),
    });
    const step = queue.shift();
    if (step === undefined) return Promise.reject(new Error("scriptedFetch: no steps left"));
    if (step instanceof Error) return Promise.reject(step);
    if (step === "hang") {
      return new Promise((_resolve, reject) => {
        const signal = init?.signal;
        // The abort reason is a DOMException (an Error) in Node; keep its name, which the adapter reads.
        const fail = () =>
          reject(signal?.reason instanceof Error ? signal.reason : new Error("aborted"));
        if (signal?.aborted) fail();
        signal?.addEventListener("abort", fail);
      });
    }
    return Promise.resolve(
      new Response(JSON.stringify(step.body), { status: step.status, headers: step.headers }),
    );
  };
  return { fetch: fakeFetch, requests };
}

/** The shape GitHub's compare endpoint returns, with `count` commits listed out of `total`. */
export function aCompareBody(count: number, total = count) {
  return {
    status: "ahead",
    ahead_by: total,
    behind_by: 0,
    total_commits: total,
    commits: Array.from({ length: count }, (_, i) => ({
      sha: String(i + 1).padStart(40, "0"),
      html_url: `https://github.com/acme/shop-api/commit/${String(i + 1).padStart(40, "0")}`,
      commit: {
        message: `change ${i + 1}`,
        author: { name: "Dev", date: "2026-12-18T09:00:00Z" },
      },
    })),
  };
}
