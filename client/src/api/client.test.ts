import { HealthResponseSchema } from "@shipwatch/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, ContractError, getJson } from "./client.js";

function respond(status: number, body: unknown, raw = false) {
  const fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response(raw ? (body as string) : JSON.stringify(body), {
        status,
        headers: { "content-type": raw ? "text/html" : "application/json" },
      }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("getJson", () => {
  it("requests the path under the API prefix and returns the parsed body", async () => {
    const fetchMock = respond(200, { status: "ok" });

    const result = await getJson("/health", HealthResponseSchema);

    expect(result).toEqual({ status: "ok" });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/health", expect.anything());
  });

  it("throws an ApiError carrying the server's status, code and message", async () => {
    respond(404, { error: { code: "NOT_FOUND", message: "Unknown service" } });

    const error = await getJson("/services/x", HealthResponseSchema).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 404, code: "NOT_FOUND", message: "Unknown service" });
  });

  it("throws an ApiError with a generic code when an error body is not the API's shape", async () => {
    respond(502, "<html>Bad gateway</html>", true);

    const error = await getJson("/health", HealthResponseSchema).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 502, code: "UNKNOWN" });
  });

  it("throws a ContractError when a 200 body does not match the schema", async () => {
    respond(200, { status: "fine" });

    await expect(getJson("/health", HealthResponseSchema)).rejects.toBeInstanceOf(ContractError);
  });

  it("throws a ContractError when a 200 body is not JSON", async () => {
    respond(200, "<html></html>", true);

    await expect(getJson("/health", HealthResponseSchema)).rejects.toBeInstanceOf(ContractError);
  });

  it("throws an ApiError with status 0 when the network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );

    const error = await getJson("/health", HealthResponseSchema).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 0, code: "NETWORK" });
  });
});

describe("getJson cancellation", () => {
  it("rethrows an abort as it is, because the caller asked for it", async () => {
    const controller = new AbortController();
    const abortError = new DOMException("aborted", "AbortError");
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        controller.abort();
        return Promise.reject(abortError);
      }),
    );

    await expect(getJson("/health", HealthResponseSchema, controller.signal)).rejects.toBe(
      abortError,
    );
  });
});
