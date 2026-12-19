import { API_PREFIX, ErrorResponseSchema } from "@shipwatch/shared";

/** The server answered, but with an error. `code` is the API's error code (docs/03). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** The server answered 2xx, but the body is not what the shared schema promises. */
export class ContractError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(message);
    this.name = "ContractError";
  }
}

interface Parser<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false };
}

export async function getJson<T>(path: string, schema: Parser<T>, signal?: AbortSignal) {
  let res: Response;
  try {
    res = await fetch(`${API_PREFIX}${path}`, { headers: { accept: "application/json" }, signal });
  } catch (err) {
    // An abort is the caller's own doing, not a failure to report.
    if (signal?.aborted) throw err;
    throw new ApiError(0, "NETWORK", "Could not reach the server");
  }

  const body: unknown = await res.json().catch(() => undefined);

  if (!res.ok) {
    const parsed = ErrorResponseSchema.safeParse(body);
    if (parsed.success) {
      throw new ApiError(res.status, parsed.data.error.code, parsed.data.error.message);
    }
    throw new ApiError(res.status, "UNKNOWN", `Request failed with status ${res.status}`);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ContractError(path, `The response from ${path} does not match the API contract`);
  }
  return parsed.data;
}
