import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineProject } from "vitest/config";

export default defineProject({
  plugins: [react()],
  resolve: {
    alias: {
      "@shipwatch/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
    },
  },
  test: {
    name: "client",
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Dates are formatted and parsed in local time; pinning the zone keeps every test independent
    // of the machine that runs it.
    env: { TZ: "UTC" },
    // Components are rendered into one shared document, so each test cleans up after itself.
    clearMocks: true,
  },
});
