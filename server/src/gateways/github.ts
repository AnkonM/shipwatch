import { Octokit } from "@octokit/rest";
import type { CompareResult, RawCommit } from "../domain/types.js";
import {
  GitHubNotFoundError,
  GitHubRateLimitError,
  GitHubUnavailableError,
  type GitHubGateway,
  type PullRequestInfo,
} from "../services/ports.js";

export interface GitHubGatewayOptions {
  /** Optional read-only token; raises GitHub's rate limit. Never logged, never put in an error. */
  token?: string | undefined;
  /** For tests: a scripted `fetch`, so nothing touches the network. */
  fetch?: typeof fetch;
  /** Per request; docs/02 says 5 seconds. */
  timeoutMs?: number;
  /** For tests: lets them hand back an already-aborted signal instead of waiting on a real timer. */
  timeoutSignal?: (ms: number) => AbortSignal;
  /**
   * Gets one warning for each request that fails for good (not for a plain not-found), with the
   * operation, the HTTP status and the error type. It never gets headers, the token or a cause.
   */
  logger?: { warn(fields: object, message: string): void };
}

const FULL_SHA = /^[0-9a-f]{40}$/;
const SHA_PREFIX = /^[0-9a-f]{7,40}$/;
const MAX_MESSAGE_LENGTH = 200;
const DEFAULT_TIMEOUT_MS = 5000;

/** The parts of an Octokit failure we look at; the rest (headers, request) is deliberately ignored. */
interface Failure {
  name?: string;
  status?: number;
  response?: { headers?: Record<string, string | number | undefined> };
}

function asFailure(err: unknown): Failure {
  return typeof err === "object" && err !== null ? err : {};
}

function isRateLimited(failure: Failure): boolean {
  if (failure.status === 429) return true;
  if (failure.status !== 403) return false;
  const headers = failure.response?.headers ?? {};
  return String(headers["x-ratelimit-remaining"]) === "0" || headers["retry-after"] !== undefined;
}

/** Turns anything Octokit throws into one of our three errors, dropping the cause. */
function toGitHubError(err: unknown) {
  const failure = asFailure(err);
  if (failure.status === 404 || failure.status === 422) return new GitHubNotFoundError();
  if (isRateLimited(failure)) return new GitHubRateLimitError();
  return new GitHubUnavailableError();
}

/**
 * Only a 5xx or a network failure is retried. A request that ran out of time is not: the second
 * try would double the wait for a caller on a budget. We ask our own signal rather than the error,
 * because Octokit reports AbortSignal.timeout() as an ordinary status-500 failure.
 */
function isRetryable(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return false;
  const failure = asFailure(err);
  return failure.status === undefined || failure.status >= 500;
}

function firstLine(message: string): string {
  return (message.split("\n")[0] ?? "").slice(0, MAX_MESSAGE_LENGTH);
}

interface GitHubCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author?: { name?: string; date?: string } | null };
}

function toRawCommit(c: GitHubCommit): RawCommit {
  return {
    sha: c.sha,
    message: firstLine(c.commit.message),
    author: c.commit.author?.name ?? "unknown",
    date: c.commit.author?.date ?? "",
    url: c.html_url,
  };
}

function splitRepo(repo: string): { owner: string; repo: string } {
  const [owner = "", name = ""] = repo.split("/");
  return { owner, repo: name };
}

export function createGitHubGateway(options: GitHubGatewayOptions = {}): GitHubGateway {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutSignal = options.timeoutSignal ?? ((ms: number) => AbortSignal.timeout(ms));
  const quiet = () => undefined;
  const octokit = new Octokit({
    // Octokit prints its own "GET ... - 404" line on a failed request. Failures go to our logger
    // as structured warnings, so the plain console lines would only be noise between them.
    log: { debug: quiet, info: quiet, warn: quiet, error: quiet },
    ...(options.token ? { auth: options.token } : {}),
    ...(options.fetch ? { request: { fetch: options.fetch } } : {}),
  });

  /** One call with its own timeout; a 5xx or network failure is retried once, nothing else. */
  async function call<T>(
    operation: string,
    send: (request: { signal: AbortSignal }) => Promise<{ data: T }>,
  ) {
    for (let attempt = 1; ; attempt++) {
      const signal = timeoutSignal(timeoutMs);
      try {
        return (await send({ signal })).data;
      } catch (err) {
        if (attempt === 1 && isRetryable(err, signal)) continue;
        const error = toGitHubError(err);
        // A bad token or a missing permission also ends up "unavailable"; the status tells them apart.
        if (!(error instanceof GitHubNotFoundError)) {
          options.logger?.warn(
            { operation, status: asFailure(err).status ?? null, error: error.name },
            "GitHub request failed",
          );
        }
        throw error;
      }
    }
  }

  return {
    async compare(repo, base, head): Promise<CompareResult> {
      // ADR-0005: only full SHAs are compared, because branch names move and cannot be cached.
      if (!FULL_SHA.test(base) || !FULL_SHA.test(head)) {
        throw new Error("compare needs two full 40-character SHAs");
      }
      const data = await call("compare", (request) =>
        octokit.rest.repos.compareCommitsWithBasehead({
          ...splitRepo(repo),
          basehead: `${base}...${head}`,
          request,
        }),
      );
      return {
        status: data.status,
        aheadBy: data.ahead_by,
        behindBy: data.behind_by,
        totalCommits: data.total_commits,
        commits: data.commits.map(toRawCommit),
      };
    },

    async getPullRequest(repo, number): Promise<PullRequestInfo> {
      const data = await call("getPullRequest", (request) =>
        octokit.rest.pulls.get({ ...splitRepo(repo), pull_number: number, request }),
      );
      return {
        number: data.number,
        title: data.title,
        state: data.state,
        merged: data.merged,
        mergeCommitSha: data.merge_commit_sha,
        headSha: data.head.sha,
      };
    },

    async listCommits(repo, limit) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new Error("listCommits needs a limit of 1 to 100");
      }
      const data = await call("listCommits", (request) =>
        octokit.rest.repos.listCommits({ ...splitRepo(repo), per_page: limit, request }),
      );
      return data.map(toRawCommit);
    },

    async resolveSha(repo, ref) {
      if (!SHA_PREFIX.test(ref)) throw new Error("resolveSha needs 7 to 40 hex characters");
      const data = await call("resolveSha", (request) =>
        octokit.rest.repos.getCommit({ ...splitRepo(repo), ref, request }),
      );
      return data.sha;
    },
  };
}
