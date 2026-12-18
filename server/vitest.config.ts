import { fileURLToPath } from "node:url";
import { defineProject } from "vitest/config";

export default defineProject({
  // Tests import shared from source so they never depend on a stale shared/dist build.
  resolve: {
    alias: {
      "@shipwatch/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
    },
  },
  test: {
    name: "server",
    environment: "node",
  },
});
