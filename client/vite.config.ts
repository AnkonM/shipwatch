import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In dev the API runs separately; in production Express serves this build from the same origin.
    proxy: { "/api": "http://localhost:8080" },
  },
});
