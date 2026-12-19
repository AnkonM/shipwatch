import { describe, expect, it, vi } from "vitest";
import { connectWhenAvailable } from "./mongo.js";

/** A connection whose initial connect and later reconnects succeed or fail as the test says. */
function fakeConnection(outcomes: ("fail" | "ok")[]) {
  const attempts: string[] = [];
  const next = (label: string) => {
    attempts.push(label);
    return outcomes.shift() === "ok"
      ? Promise.resolve()
      : Promise.reject(new Error(`${label} failed`));
  };
  return {
    attempts,
    connection: {
      asPromise: () => next("asPromise"),
      openUri: () => next("openUri"),
    },
  };
}

const url = "mongodb://localhost:27017/shipwatch";
const wait = () => Promise.resolve();

describe("connectWhenAvailable", () => {
  it("waits for the connection that is already starting, then builds the indexes", async () => {
    const { connection, attempts } = fakeConnection(["ok"]);
    const afterConnect = vi.fn(() => Promise.resolve());

    await connectWhenAvailable({ connection, url, afterConnect, onRetry: vi.fn(), wait });

    expect(attempts).toEqual(["asPromise"]);
    expect(afterConnect).toHaveBeenCalledOnce();
  });

  it("reopens the connection after a failure and keeps trying until Mongo is back", async () => {
    const { connection, attempts } = fakeConnection(["fail", "fail", "ok"]);
    const onRetry = vi.fn();
    const afterConnect = vi.fn(() => Promise.resolve());

    await connectWhenAvailable({ connection, url, afterConnect, onRetry, wait, retryDelayMs: 50 });

    expect(attempts).toEqual(["asPromise", "openUri", "openUri"]);
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledWith(expect.any(Error), 50);
    expect(afterConnect).toHaveBeenCalledOnce();
  });

  it("waits between attempts", async () => {
    const { connection } = fakeConnection(["fail", "ok"]);
    const waits: number[] = [];

    await connectWhenAvailable({
      connection,
      url,
      afterConnect: () => Promise.resolve(),
      onRetry: vi.fn(),
      wait: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
      retryDelayMs: 1234,
    });

    expect(waits).toEqual([1234]);
  });

  it("retries only the index step when the connection itself is fine", async () => {
    const { connection, attempts } = fakeConnection(["ok"]);
    const afterConnect = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error("indexes failed"))
      .mockResolvedValueOnce(undefined);
    const onRetry = vi.fn();

    await connectWhenAvailable({ connection, url, afterConnect, onRetry, wait });

    // Reopening an active connection would throw, so it must not be attempted.
    expect(attempts).toEqual(["asPromise"]);
    expect(afterConnect).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("stops retrying once told to shut down", async () => {
    const { connection, attempts } = fakeConnection(["fail", "fail", "fail"]);
    const controller = new AbortController();
    const onRetry = vi.fn(() => controller.abort());

    await connectWhenAvailable({
      connection,
      url,
      afterConnect: () => Promise.resolve(),
      onRetry,
      wait,
      signal: controller.signal,
    });

    expect(attempts).toEqual(["asPromise"]);
  });
});
