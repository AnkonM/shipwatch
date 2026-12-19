import mongoose, { type Connection } from "mongoose";

/**
 * Opens a connection without waiting for it. The server starts and reports not-ready while Mongo
 * is down (docs/02), so callers decide whether to await `connection.asPromise()`.
 */
export function createMongoConnection(
  url: string,
  options: { dbName?: string; serverSelectionTimeoutMS?: number } = {},
): Connection {
  return mongoose.createConnection(url, {
    // Bounds how long an operation waits for a server once connected and then cut off.
    serverSelectionTimeoutMS: 5_000,
    ...options,
    // Fail fast instead of queueing: an ingest request during an outage should get an error
    // now, not hang until Mongo returns. CI retries; a silent wait helps nobody.
    bufferCommands: false,
    // Indexes are created once, explicitly, at boot (createIndexes); never implicitly per model.
    autoIndex: false,
  });
}
