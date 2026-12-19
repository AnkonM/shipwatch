// Inputs the domain receives from outer layers. They live here, not in services/ports.ts,
// because domain/ may not import from services/; the GitHub port reuses these shapes.

export type CompareStatus = "ahead" | "behind" | "identical" | "diverged";

export interface RawCommit {
  sha: string;
  message: string;
  author: string;
  date: string;
  url: string;
}

/** Result of GitHub's compare(base, head). */
export interface CompareResult {
  status: CompareStatus;
  aheadBy: number;
  behindBy: number;
  totalCommits: number;
  commits: RawCommit[];
}
