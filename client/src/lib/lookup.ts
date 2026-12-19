export type LookupMode = "pr" | "sha";

export type LookupValidation =
  | { ok: true; lookup: { pr: number; sha?: undefined } | { sha: string; pr?: undefined } }
  | { ok: false; error: string };

const MAX_PR = 999_999_999; // the API's limit (shared LookupQuerySchema)
const PR_ERROR = "PR number must be a whole number, like 123";

/** Checks the input before any call, so a typo never costs a request or a GitHub lookup. */
export function validateLookup(mode: LookupMode, raw: string): LookupValidation {
  const value = raw.trim();
  if (mode === "pr") {
    const digits = value.replace(/^#/, "");
    if (digits === "") return { ok: false, error: "Enter a PR number" };
    if (!/^\d+$/.test(digits)) return { ok: false, error: PR_ERROR };
    const pr = Number(digits);
    if (pr < 1 || pr > MAX_PR) return { ok: false, error: PR_ERROR };
    return { ok: true, lookup: { pr } };
  }
  if (value === "") return { ok: false, error: "Enter a commit SHA" };
  if (!/^[0-9a-f]{7,40}$/i.test(value)) {
    return { ok: false, error: "SHA must be 7 to 40 hex characters (0-9, a-f)" };
  }
  return { ok: true, lookup: { sha: value.toLowerCase() } };
}
