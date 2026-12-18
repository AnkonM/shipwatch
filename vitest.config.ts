import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["shared", "server", "client"],
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      include: ["shared/src/**", "server/src/**", "client/src/**"],
      exclude: ["**/*.test.{ts,tsx}", "**/main.{ts,tsx}"],
    },
  },
});
