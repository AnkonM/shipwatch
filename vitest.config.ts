import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["shared", "server", "client"],
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      include: ["shared/src/**", "server/src/**", "client/src/**"],
      exclude: ["**/*.test.{ts,tsx}", "**/main.{ts,tsx}"],
      // docs/05 gates; a run below any of them fails `npm run test:coverage`. Each glob is measured
      // on its own files, so a well-tested domain cannot hide a thin service layer.
      thresholds: {
        "server/src/domain/**": { lines: 95, branches: 90 },
        "server/src/**": { lines: 85, branches: 75 },
        "client/src/**": { lines: 70, branches: 60 },
      },
    },
  },
});
