const FULL_SHA = /^[0-9a-f]{40}$/i;
const SHA_PREFIX = /^[0-9a-f]{7,40}$/i;

export function normalizeSha(s: string): string {
  if (!FULL_SHA.test(s)) {
    throw new Error(`Invalid sha: expected 40 hex characters, got ${JSON.stringify(s)}`);
  }
  return s.toLowerCase();
}

export function shortSha(s: string): string {
  return s.slice(0, 7);
}

export function isHexPrefix(s: string): boolean {
  return SHA_PREFIX.test(s);
}
