import type { z, ZodError } from "zod";
import { ValidationError, type ErrorDetail } from "../errors.js";

/**
 * One detail per problem, keyed by field path. An unknown field is reported under its own name
 * (zod reports it on the object), and a problem with the whole body is reported as `body`.
 */
export function issuesToDetails(error: ZodError): ErrorDetail[] {
  return error.issues.flatMap((issue): ErrorDetail[] => {
    if (issue.code === "unrecognized_keys") {
      const parent = issue.path.join(".");
      return issue.keys.map((key) => ({
        path: parent === "" ? key : `${parent}.${key}`,
        message: "is not an accepted field",
      }));
    }
    return [{ path: issue.path.join(".") || "body", message: issue.message }];
  });
}

/** Parses untrusted input at the edge (AGENTS.md); a failure is a 400 listing every problem. */
export function parseWith<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError("Invalid request", issuesToDetails(result.error));
  return result.data;
}
