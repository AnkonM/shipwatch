import { afterEach, describe, expect, it, vi } from "vitest";
import { systemDeadline } from "./deadline.js";

afterEach(() => {
  vi.useRealTimers();
});

describe("systemDeadline", () => {
  it("expires after the given time and not before", async () => {
    vi.useFakeTimers();
    let expired = false;
    void systemDeadline(1000).expired.then(() => (expired = true));

    await vi.advanceTimersByTimeAsync(999);
    expect(expired).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(expired).toBe(true);
  });

  it("can be cancelled, which clears its timer so it never keeps the process alive", () => {
    vi.useFakeTimers();
    const deadline = systemDeadline(1000);

    deadline.cancel();

    expect(vi.getTimerCount()).toBe(0);
  });
});
