import { describe, expect, it } from "vitest";
import { createQueryClient, STALE_TIME_MS } from "./queryClient.js";

describe("createQueryClient", () => {
  it("keeps data fresh for 15 seconds", () => {
    expect(STALE_TIME_MS).toBe(15_000);
    expect(createQueryClient().getDefaultOptions().queries?.staleTime).toBe(15_000);
  });

  it("does not poll", () => {
    expect(createQueryClient().getDefaultOptions().queries?.refetchInterval).toBeUndefined();
  });

  it("gives every call its own client, so no cache is shared", () => {
    expect(createQueryClient()).not.toBe(createQueryClient());
  });
});
