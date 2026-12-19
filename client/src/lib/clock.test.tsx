import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClockContext, useNow } from "./clock.js";

afterEach(() => vi.useRealTimers());

describe("useNow", () => {
  it("reads the real clock when nothing is provided", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00.000Z"));

    const { result } = renderHook(() => useNow());

    expect(result.current.toISOString()).toBe("2026-12-18T12:00:00.000Z");
  });

  it("reads the provided clock instead", () => {
    const fixed = new Date("2020-01-01T00:00:00.000Z");

    const { result } = renderHook(() => useNow(), {
      wrapper: ({ children }) => (
        <ClockContext.Provider value={() => fixed}>{children}</ClockContext.Provider>
      ),
    });

    expect(result.current).toBe(fixed);
  });
});
