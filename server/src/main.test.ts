import { describe, expect, it } from "vitest";
import { API_PREFIX } from "@shipwatch/shared";

describe("server workspace", () => {
  it("resolves the shared package from source during tests", () => {
    expect(API_PREFIX).toBe("/api/v1");
  });
});
