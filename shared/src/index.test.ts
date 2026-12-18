import { describe, expect, it } from "vitest";
import { API_PREFIX } from "./index.js";

describe("shared contract", () => {
  it("versions every API route under /api/v1", () => {
    expect(API_PREFIX).toBe("/api/v1");
  });
});
