import type { GitHubGateway } from "./ports.js";

/**
 * Wraps a gateway so that at most `max` GitHub calls run at once across every method; the rest
 * wait their turn in the order they asked (ADR-0005: 4 at a time, so one busy page cannot spend
 * the whole rate limit in a burst). A failed call frees its slot like any other.
 */
export function limitGateway(gateway: GitHubGateway, max: number): GitHubGateway {
  let active = 0;
  const waiting: (() => void)[] = [];

  function run<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        active += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            active -= 1;
            waiting.shift()?.();
          });
      };
      if (active < max) start();
      else waiting.push(start);
    });
  }

  return {
    compare: (repo, base, head) => run(() => gateway.compare(repo, base, head)),
    getPullRequest: (repo, number) => run(() => gateway.getPullRequest(repo, number)),
    resolveSha: (repo, ref) => run(() => gateway.resolveSha(repo, ref)),
  };
}
