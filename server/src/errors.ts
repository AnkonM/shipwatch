import type { ErrorCodeSchema } from "@shipwatch/shared";
import type { z } from "zod";

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export interface ErrorDetail {
  path: string;
  message: string;
}

/** An error the API answers deliberately, in the docs/03 shape. Anything else becomes a 500. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  constructor(message = "Invalid request", details?: ErrorDetail[]) {
    super(400, "VALIDATION_ERROR", message, details);
  }
}

export class UnauthorizedError extends AppError {
  // One message for every failure (missing, malformed, unknown, revoked), so it reveals nothing.
  constructor(message = "Missing or invalid API key") {
    super(401, "UNAUTHORIZED", message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super(404, "NOT_FOUND", message);
  }
}

export class ConflictError extends AppError {
  constructor(message: string) {
    super(409, "CONFLICT", message);
  }
}

/** A read that needs GitHub could not get it (docs/03: only lookup by PR does). */
export class UpstreamError extends AppError {
  constructor(message = "GitHub could not be reached") {
    super(502, "UPSTREAM_ERROR", message);
  }
}
