/** One time budget for a read that may wait on GitHub (overview, service page); docs/02 resilience 4. */
export const READ_BUDGET_MS = 8000;

/** A point in time that a request must not outlast, as a promise that resolves when it passes. */
export interface Deadline {
  expired: Promise<void>;
  /** Stops the timer, so a request that finished early leaves nothing running. */
  cancel(): void;
}

export type MakeDeadline = (ms: number) => Deadline;

/** The real clock version; tests pass their own, so no test waits on a timer. */
export const systemDeadline: MakeDeadline = (ms) => {
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return { expired, cancel: () => clearTimeout(timer) };
};
