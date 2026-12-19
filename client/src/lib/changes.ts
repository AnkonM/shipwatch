import { datetimeLocalToIso } from "./format.js";

export interface ChangesInput {
  /** Value of the datetime-local input. */
  at: string;
  /** Raw text of the minutes input. */
  windowMinutes: string;
}

export type ChangesValidation =
  | { ok: true; params: { at: string; windowMinutes: number } }
  | { ok: false; field: "at" | "windowMinutes"; error: string };

/** The API rejects a future time with a 400; checking here gives a clearer message first. */
export function validateChanges(input: ChangesInput, now: Date): ChangesValidation {
  const at = datetimeLocalToIso(input.at);
  if (at === null) return { ok: false, field: "at", error: "Enter the incident time" };
  if (new Date(at).getTime() > now.getTime()) {
    return { ok: false, field: "at", error: "The incident time can't be in the future" };
  }
  const minutes = input.windowMinutes.trim();
  const windowMinutes = Number(minutes);
  if (!/^\d+$/.test(minutes) || windowMinutes < 1 || windowMinutes > 1440) {
    return {
      ok: false,
      field: "windowMinutes",
      error: "Window must be a whole number of minutes from 1 to 1440",
    };
  }
  return { ok: true, params: { at, windowMinutes } };
}
