import { createHash, randomBytes } from "node:crypto";
import type { ApiKeyRecord, ApiKeyRepo, Clock } from "./ports.js";

/** `sw_` plus 32 random bytes as base64url (43 characters). */
export const API_KEY_PATTERN = /^sw_[A-Za-z0-9_-]{43}$/;
/** What `key:revoke` accepts: the 8-character prefix, not a whole key. */
const PREFIX_PATTERN = /^sw_[A-Za-z0-9_-]{5}$/;
const PREFIX_LENGTH = 8;
const MAX_LABEL_LENGTH = 64;

/** A problem the person running the CLI can fix; its message is safe to print. */
export class ApiKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiKeyError";
  }
}

export function generateApiKey(): string {
  return `sw_${randomBytes(32).toString("base64url")}`;
}

/** Only this hash is ever stored (AGENTS.md security rules). */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

export function prefixOf(key: string): string {
  return key.slice(0, PREFIX_LENGTH);
}

export interface IssuedApiKey {
  id: string;
  label: string;
  prefix: string;
  /** The only copy of the key; the caller shows it once and drops it. */
  key: string;
}

export async function issueApiKey(
  repo: ApiKeyRepo,
  clock: Clock,
  rawLabel: string,
): Promise<IssuedApiKey> {
  const label = rawLabel.trim();
  if (label.length < 1 || label.length > MAX_LABEL_LENGTH) {
    throw new ApiKeyError(`The label must be 1-${MAX_LABEL_LENGTH} characters.`);
  }
  const key = generateApiKey();
  const prefix = prefixOf(key);
  const { id } = await repo.create({
    label,
    prefix,
    keyHash: hashApiKey(key),
    createdAt: clock.now(),
  });
  return { id, label, prefix, key };
}

/**
 * Revokes the single active key with this prefix. The prefix holds only 5 random characters, so
 * a clash is unlikely but possible; then nothing is revoked rather than guessing.
 */
export async function revokeApiKeyByPrefix(
  repo: ApiKeyRepo,
  clock: Clock,
  prefix: string,
): Promise<ApiKeyRecord> {
  if (!PREFIX_PATTERN.test(prefix)) {
    throw new ApiKeyError("The prefix is the first 8 characters of the key, for example sw_Ab3xY.");
  }
  const matches = await repo.findActiveByPrefix(prefix);
  const [only] = matches;
  if (only === undefined) throw new ApiKeyError(`No active key has the prefix ${prefix}.`);
  if (matches.length > 1) {
    throw new ApiKeyError(
      `${matches.length} active keys have the prefix ${prefix}; refusing to guess which to revoke.`,
    );
  }
  await repo.revoke(only.id, clock.now());
  return only;
}
