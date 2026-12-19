import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEnvFileIfPresent } from "./run.js";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "shipwatch-env-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.SHIPWATCH_TEST_A;
  delete process.env.SHIPWATCH_TEST_B;
  vi.restoreAllMocks();
});

describe("loadEnvFileIfPresent", () => {
  it("says nothing and changes nothing when there is no .env file", () => {
    const out = vi.spyOn(process.stdout, "write");
    const err = vi.spyOn(process.stderr, "write");

    loadEnvFileIfPresent(join(dir, ".env"));

    expect(out).not.toHaveBeenCalled();
    expect(err).not.toHaveBeenCalled();
  });

  it("loads the variables of a .env file that exists", () => {
    const file = join(dir, ".env");
    writeFileSync(file, "SHIPWATCH_TEST_A=from-file\n");

    loadEnvFileIfPresent(file);

    expect(process.env.SHIPWATCH_TEST_A).toBe("from-file");
  });

  it("does not override a variable that is already set", () => {
    const file = join(dir, ".env");
    writeFileSync(file, "SHIPWATCH_TEST_B=from-file\n");
    process.env.SHIPWATCH_TEST_B = "from-shell";

    loadEnvFileIfPresent(file);

    expect(process.env.SHIPWATCH_TEST_B).toBe("from-shell");
  });
});
