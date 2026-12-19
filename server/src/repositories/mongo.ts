import mongoose, { type ConnectOptions, type Connection } from "mongoose";

interface MongoOptions {
  dbName?: string;
  serverSelectionTimeoutMS?: number;
}

function connectOptions(options: MongoOptions): ConnectOptions {
  return {
    // How long one attempt waits for a server before it fails and the retry loop takes over.
    serverSelectionTimeoutMS: 5_000,
    ...options,
    // Fail fast instead of queueing: an ingest request during an outage should get an error
    // now, not hang until Mongo returns.
    bufferCommands: false,
    // Indexes are created once, explicitly, at boot (createIndexes); never implicitly per model.
    autoIndex: false,
  };
}

/**
 * Opens a connection without waiting for it. The server starts and reports not-ready while Mongo
 * is down (docs/02), so callers decide whether to await it (see connectWhenAvailable).
 */
export function createMongoConnection(url: string, options: MongoOptions = {}): Connection {
  return mongoose.createConnection(url, connectOptions(options));
}

/** The two Connection methods the retry loop uses; a real Connection satisfies this. */
export interface ReopenableConnection {
  asPromise(): Promise<unknown>;
  openUri(url: string, options: ConnectOptions): Promise<unknown>;
}

export interface ConnectWhenAvailableOptions {
  connection: ReopenableConnection;
  url: string;
  /** Runs once connected, e.g. creating indexes. Retried on its own if it fails. */
  afterConnect: () => Promise<void>;
  onRetry: (err: unknown, retryInMs: number) => void;
  retryDelayMs?: number;
  /** Injected so tests need no real delay. */
  wait?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  options?: MongoOptions;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Resolves once Mongo is connected and `afterConnect` has run, retrying forever while it is not
 * (a failed first connection is not retried by the driver). Lets the server start, answer
 * /health and report /ready 503 during an outage, then recover without a restart.
 */
export async function connectWhenAvailable(opts: ConnectWhenAvailableOptions): Promise<void> {
  const { connection, url, afterConnect, onRetry, signal } = opts;
  const retryDelayMs = opts.retryDelayMs ?? 5_000;
  const wait = opts.wait ?? sleep;

  let firstAttempt = true;
  let connected = false;
  for (;;) {
    try {
      if (!connected) {
        // The first attempt is already underway (createMongoConnection); later ones reopen it.
        await (firstAttempt
          ? connection.asPromise()
          : connection.openUri(url, connectOptions(opts.options ?? {})));
        connected = true;
      }
      await afterConnect();
      return;
    } catch (err) {
      firstAttempt = false;
      onRetry(err, retryDelayMs);
      if (signal?.aborted) return;
      await wait(retryDelayMs);
      if (signal?.aborted) return;
    }
  }
}
