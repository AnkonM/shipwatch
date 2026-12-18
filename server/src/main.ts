import { createApp } from "./app.js";

// Validated configuration replaces this read in T2.2.
const port = Number(process.env.PORT ?? 8080);

const server = createApp().listen(port, () => {
  console.log(`shipwatch listening on port ${port}`);
});

// Docker sends SIGTERM on stop; close cleanly so in-flight requests finish.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
