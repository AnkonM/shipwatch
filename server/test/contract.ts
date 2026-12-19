import { ErrorResponseSchema } from "@shipwatch/shared";
import type { z } from "zod";

/**
 * Parses a response body with its shared schema, so a test fails if the server drifts from the
 * contract the client relies on (docs/05 "Contract"), and returns it fully typed.
 */
export function expectContract<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  return schema.parse(body);
}

/** The `error` object of a docs/03 error response. */
export function errorOf(res: { body: unknown }) {
  return expectContract(ErrorResponseSchema, res.body).error;
}
