import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

// A caller may bring its own id to follow a request across systems. Only plain characters are
// accepted: anything else could forge or break log lines.
const ACCEPTED_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** Gives every request an id, available as `res.locals.requestId` and in `x-request-id`. */
export function requestId(): RequestHandler {
  return (req, res, next) => {
    const inbound = req.get("x-request-id");
    const id = inbound !== undefined && ACCEPTED_ID.test(inbound) ? inbound : randomUUID();
    res.locals.requestId = id;
    res.setHeader("x-request-id", id);
    next();
  };
}
