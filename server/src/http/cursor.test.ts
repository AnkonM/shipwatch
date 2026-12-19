import { describe, expect, it } from "vitest";
import { T0 } from "../../test/builders.js";
import { ValidationError } from "../errors.js";
import { decodeCursor, encodeCursor } from "./cursor.js";

const b64 = (text: string) => Buffer.from(text).toString("base64url");

describe("timeline cursor", () => {
  it("comes back unchanged after encoding and decoding", () => {
    const cursor = { deployedAt: T0, id: "6b26802d8fb904052859108f" };

    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it("is URL-safe text, so it can sit in a query string as it is", () => {
    const text = encodeCursor({ deployedAt: T0, id: "id with spaces/and?symbols=1&2" });

    expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("keeps the exact millisecond", () => {
    const at = new Date("2026-12-18T09:00:00.123Z");

    expect(decodeCursor(encodeCursor({ deployedAt: at, id: "x" })).deployedAt).toEqual(at);
  });

  it.each([
    { name: "empty", text: "" },
    { name: "not base64", text: "!!! not a cursor !!!" },
    { name: "not JSON", text: b64("hello") },
    { name: "an array", text: b64("[1,2]") },
    { name: "no id", text: b64('{"t":1}') },
    { name: "no time", text: b64('{"i":"a"}') },
    { name: "a time that is text", text: b64('{"t":"2026","i":"a"}') },
    { name: "a fractional time", text: b64('{"t":1.5,"i":"a"}') },
    { name: "an infinite time", text: b64('{"t":1e999,"i":"a"}') },
    { name: "a time no Date can hold", text: b64('{"t":9e15,"i":"a"}') },
    { name: "an empty id", text: b64('{"t":1,"i":""}') },
    { name: "an id over 128 characters", text: b64(`{"t":1,"i":"${"x".repeat(129)}"}`) },
    { name: "an extra field", text: b64('{"t":1,"i":"a","extra":true}') },
  ])("rejects a cursor that is $name, as a 400 on `before`", ({ text }) => {
    let error: unknown;
    try {
      decodeCursor(text);
    } catch (err) {
      error = err;
    }

    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).details).toEqual([
      { path: "before", message: "is not a valid cursor" },
    ]);
  });
});
