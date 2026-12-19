import { createApp } from "./app.js";
import { ConfigError, parseConfig, type Config } from "./config.js";

function loadConfig(): Config {
  try {
    return parseConfig(process.env);
  } catch (err) {
    // Refuse to start: running with a half-understood configuration fails later and less clearly.
    if (err instanceof ConfigError) {
      console.error(err.message);
      process.exit(1);
    }
    throw err;
  }
}

const config = loadConfig();

const server = createApp().listen(config.port, () => {
  console.log(`shipwatch listening on port ${config.port}`);
});

// Docker sends SIGTERM on stop; close cleanly so in-flight requests finish.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
