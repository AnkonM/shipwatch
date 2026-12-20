import type { ErrorRequestHandler, Response } from "express";
import { ZodError } from "zod";
import type { Logger } from "../../logger.js";
import { AppError, type ErrorCode, type ErrorDetail } from "../../errors.js";
import { issuesToDetails } from "../validate.js";

interface Mapped {
  status: number;
  code: ErrorCode;
  message: string;
  details?: ErrorDetail[];
}

const INTERNAL: Mapped = { status: 500, code: "INTERNAL", message: "Internal server error" };

function bodyParserType(err: unknown): string | undefined {
  if (typeof err !== "object" || err === null || !("type" in err)) return undefined;
  return typeof err.type === "string" ? err.type : undefined;
}

function isFrameworkBadRequest(err: unknown): boolean {
  return typeof err === "object" && err !== null && "status" in err && err.status === 400;
}

function map(err: unknown): Mapped {
  if (err instanceof AppError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      ...(err.details && { details: err.details }),
    };
  }
  if (err instanceof ZodError) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid request",
      details: issuesToDetails(err),
    };
  }
  const type = bodyParserType(err);
  if (type === "entity.too.large") {
    return { status: 413, code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" };
  }
  if (type !== undefined && type.startsWith("entity.")) {
    return { status: 400, code: "VALIDATION_ERROR", message: "Request body is not valid JSON" };
  }
  // Express itself rejects some requests (e.g. a path with broken percent-encoding) with a 400.
  // After the body-parser checks, which are 400s with a more specific message.
  if (isFrameworkBadRequest(err)) {
    return { status: 400, code: "VALIDATION_ERROR", message: "Invalid request" };
  }
  return INTERNAL;
}

/**
 * The last middleware. Known errors become the docs/03 shape; everything else is a generic 500.
 * The cause of a 500 goes to the log with the request id, never into the response.
 */
export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, _req, res: Response, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const mapped = map(err);
    if (mapped.status >= 500) {
      const reqId = (res.locals as { requestId?: string }).requestId;
      logger.child({ reqId }).error({ err }, "unhandled error");
    }
    res.status(mapped.status).json({
      error: {
        code: mapped.code,
        message: mapped.message,
        ...(mapped.details && { details: mapped.details }),
      },
    });
  };
}
