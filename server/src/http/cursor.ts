import { z } from "zod";
import type { TimelineCursor } from "../domain/pagination.js";
import { ValidationError } from "../errors.js";

// Short keys keep the cursor short; it is opaque to clients, who only hand it back.
const CursorSchema = z.strictObject({
  t: z.number().int().min(-8.64e15).max(8.64e15),
  i: z.string().min(1).max(128),
});

/** The cursor a client passes back as `before`: URL-safe text that hides its own structure. */
export function encodeCursor(cursor: TimelineCursor): string {
  const body = { t: cursor.deployedAt.getTime(), i: cursor.id };
  return Buffer.from(JSON.stringify(body)).toString("base64url");
}

/** Anything that is not a cursor we made is a 400 on `before`, never a 500. */
export function decodeCursor(text: string): TimelineCursor {
  const invalid = () =>
    new ValidationError("Invalid request", [{ path: "before", message: "is not a valid cursor" }]);
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(text, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }
  const parsed = CursorSchema.safeParse(raw);
  if (!parsed.success) throw invalid();
  return { deployedAt: new Date(parsed.data.t), id: parsed.data.i };
}
