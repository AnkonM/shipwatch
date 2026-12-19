import type { CompareResult, RawCommit } from "../../src/domain/types.js";
import type { GitHubGateway, PullRequestInfo } from "../../src/services/ports.js";

const key = (...parts: string[]) => parts.join("|");

/**
 * A scriptable GitHub: each answer is set per call shape, and every call is logged. An unscripted
 * call throws, so a test fails if the code reaches GitHub when it should not have.
 */
export class FakeGitHub implements GitHubGateway {
  readonly calls = {
    compare: [] as { repo: string; base: string; head: string }[],
    getPullRequest: [] as { repo: string; number: number }[],
    resolveSha: [] as { repo: string; ref: string }[],
    listCommits: [] as { repo: string; limit: number }[],
  };
  private readonly compares = new Map<string, CompareResult | Error | Promise<CompareResult>>();
  private readonly pulls = new Map<string, PullRequestInfo | Error>();
  private readonly shas = new Map<string, string | Error>();
  private readonly lists = new Map<string, RawCommit[] | Error>();
  private failure: Error | undefined;

  /** `answer` may be a promise the test settles later (or never), to model a slow GitHub. */
  whenCompare(
    repo: string,
    base: string,
    head: string,
    answer: CompareResult | Error | Promise<CompareResult>,
  ): this {
    this.compares.set(key(repo, base, head), answer);
    return this;
  }

  whenPullRequest(repo: string, number: number, answer: PullRequestInfo | Error): this {
    this.pulls.set(key(repo, String(number)), answer);
    return this;
  }

  whenResolve(repo: string, ref: string, answer: string | Error): this {
    this.shas.set(key(repo, ref), answer);
    return this;
  }

  /** The newest-first commits `listCommits` returns for a repo, whatever the limit. */
  whenListCommits(repo: string, answer: RawCommit[] | Error): this {
    this.lists.set(repo, answer);
    return this;
  }

  /** Every call fails with this error, whatever was scripted (a GitHub outage). */
  failEverything(error: Error): this {
    this.failure = error;
    return this;
  }

  compare(repo: string, base: string, head: string): Promise<CompareResult> {
    this.calls.compare.push({ repo, base, head });
    return this.answer(this.compares.get(key(repo, base, head)), `compare ${repo} ${base} ${head}`);
  }

  getPullRequest(repo: string, number: number): Promise<PullRequestInfo> {
    this.calls.getPullRequest.push({ repo, number });
    return this.answer(this.pulls.get(key(repo, String(number))), `pull ${repo} #${number}`);
  }

  resolveSha(repo: string, ref: string): Promise<string> {
    this.calls.resolveSha.push({ repo, ref });
    return this.answer(this.shas.get(key(repo, ref)), `resolve ${repo} ${ref}`);
  }

  listCommits(repo: string, limit: number): Promise<RawCommit[]> {
    this.calls.listCommits.push({ repo, limit });
    const scripted = this.lists.get(repo);
    return this.answer(
      scripted instanceof Array ? scripted.slice(0, limit) : scripted,
      `list ${repo}`,
    );
  }

  private answer<T>(scripted: T | Error | Promise<T> | undefined, what: string): Promise<T> {
    const result = this.failure ?? scripted;
    if (result === undefined) return Promise.reject(new Error(`FakeGitHub: unscripted ${what}`));
    return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
  }
}
