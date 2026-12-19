import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["shared", "server", "client"],
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      include: ["shared/src/**", "server/src/**", "client/src/**"],
      exclude: ["**/*.test.{ts,tsx}", "**/main.{ts,tsx}"],
      // docs/05 gates. Domain is gated from M1; server and client gates are added in T5.6.
      thresholds: {
        "server/src/domain/**": { lines: 95, branches: 90 },
      },
    },
  },
});
