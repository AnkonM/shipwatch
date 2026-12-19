import { describe, expect, it, vi } from "vitest";

// Octokit binds console.warn when it loads, so spying on the console cannot see its output. This
// checks the options we hand it instead, with Octokit replaced by a stand-in that records them.
const constructed = vi.hoisted(() => [] as unknown[]);
vi.mock("@octokit/rest", () => ({
  Octokit: class {
    rest = {};
    constructor(options: unknown) {
      constructed.push(options);
    }
  },
}));

import { createGitHubGateway } from "./github.js";

describe("the options given to Octokit", () => {
  it("replace its console logger with silent functions, because failures go to our own log", () => {
    createGitHubGateway({ token: "ghp_x" });

    const { log } = constructed[0] as { log?: Record<string, unknown> };
    expect(Object.keys(log ?? {}).sort()).toEqual(["debug", "error", "info", "warn"]);
    for (const level of ["debug", "info", "warn", "error"]) {
      const write = log?.[level] as (...args: unknown[]) => unknown;
      expect(write("GET /repos/o/r - 404")).toBeUndefined();
    }
  });

  it("do not stop the token from being passed", () => {
    createGitHubGateway({ token: "ghp_x" });

    expect(constructed.at(-1)).toMatchObject({ auth: "ghp_x" });
  });
});
