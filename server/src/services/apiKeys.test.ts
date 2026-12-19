import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { T0 } from "../../test/builders.js";
import { FakeApiKeyRepo } from "../../test/fakes/apiKeyRepo.js";
import { FixedClock } from "../../test/fakes/clock.js";
import {
  API_KEY_PATTERN,
  ApiKeyError,
  generateApiKey,
  hashApiKey,
  issueApiKey,
  listApiKeys,
  prefixOf,
  revokeApiKeyById,
  revokeApiKeyByPrefix,
} from "./apiKeys.js";

const clock = new FixedClock(T0);

describe("generateApiKey", () => {
  it("makes sw_ followed by 43 URL-safe characters", () => {
    expect(generateApiKey()).toMatch(/^sw_[A-Za-z0-9_-]{43}$/);
  });

  it("makes a different key every time", () => {
    const keys = new Set(Array.from({ length: 200 }, () => generateApiKey()));

    expect(keys.size).toBe(200);
  });

  it("produces keys the validation pattern accepts", () => {
    expect(API_KEY_PATTERN.test(generateApiKey())).toBe(true);
  });
});

describe("API_KEY_PATTERN", () => {
  const valid = `sw_${"A".repeat(43)}`;

  it.each([
    { name: "no prefix", key: "A".repeat(46) },
    { name: "too short", key: `sw_${"A".repeat(42)}` },
    { name: "too long", key: `sw_${"A".repeat(44)}` },
    { name: "a character outside base64url", key: `sw_${"A".repeat(42)}+` },
    { name: "trailing whitespace", key: `${valid} ` },
    { name: "a trailing newline", key: `${valid}\n` },
    { name: "an empty string", key: "" },
  ])("rejects $name", ({ key }) => {
    expect(API_KEY_PATTERN.test(key)).toBe(false);
  });

  it("accepts a well-formed key", () => {
    expect(API_KEY_PATTERN.test(valid)).toBe(true);
  });
});

describe("hashApiKey and prefixOf", () => {
  it("hashes with SHA-256 as lowercase hex", () => {
    const key = `sw_${"B".repeat(43)}`;

    expect(hashApiKey(key)).toBe(createHash("sha256").update(key).digest("hex"));
    expect(hashApiKey(key)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("hashes the same key to the same value and different keys apart", () => {
    expect(hashApiKey("sw_a")).toBe(hashApiKey("sw_a"));
    expect(hashApiKey("sw_a")).not.toBe(hashApiKey("sw_b"));
  });

  it("takes the first 8 characters, sw_ included, as the prefix", () => {
    expect(prefixOf(`sw_Ab3xYz${"q".repeat(37)}`)).toBe("sw_Ab3xY");
  });
});

describe("issueApiKey", () => {
  it("returns the key once and stores only its hash and prefix", async () => {
    const repo = new FakeApiKeyRepo();

    const issued = await issueApiKey(repo, clock, "ci");

    expect(issued.key).toMatch(API_KEY_PATTERN);
    expect(repo.records).toHaveLength(1);
    expect(repo.records[0]).toMatchObject({
      label: "ci",
      prefix: prefixOf(issued.key),
      keyHash: hashApiKey(issued.key),
      createdAt: T0,
    });
    expect(JSON.stringify(repo.records)).not.toContain(issued.key);
  });

  it("returns the id of the stored record", async () => {
    const repo = new FakeApiKeyRepo();

    const issued = await issueApiKey(repo, clock, "ci");

    expect(issued.id).toBe(repo.records[0]?.id);
  });

  it("trims the label", async () => {
    const repo = new FakeApiKeyRepo();

    await issueApiKey(repo, clock, "  deploy bot  ");

    expect(repo.records[0]?.label).toBe("deploy bot");
  });

  it.each([
    { name: "empty", label: "" },
    { name: "only spaces", label: "   " },
    { name: "longer than 64 characters", label: "x".repeat(65) },
  ])("rejects a label that is $name and stores nothing", async ({ label }) => {
    const repo = new FakeApiKeyRepo();

    await expect(issueApiKey(repo, clock, label)).rejects.toBeInstanceOf(ApiKeyError);
    expect(repo.records).toHaveLength(0);
  });
});

describe("revokeApiKeyByPrefix", () => {
  async function repoWithKeys(...labels: string[]) {
    const repo = new FakeApiKeyRepo();
    const keys: string[] = [];
    for (const label of labels) keys.push((await issueApiKey(repo, clock, label)).key);
    return { repo, keys };
  }

  it("revokes the one active key with that prefix and says which", async () => {
    const { repo, keys } = await repoWithKeys("ci", "other");

    const revoked = await revokeApiKeyByPrefix(repo, clock, prefixOf(keys[0] ?? ""));

    expect(revoked.label).toBe("ci");
    expect(repo.records[0]?.revokedAt).toEqual(T0);
    expect(repo.records[1]?.revokedAt).toBeUndefined();
  });

  it("refuses when no active key has the prefix", async () => {
    const { repo } = await repoWithKeys("ci");

    await expect(revokeApiKeyByPrefix(repo, clock, "sw_nope1")).rejects.toThrow(/no active key/i);
  });

  it("refuses to guess when several active keys share the prefix, and revokes none", async () => {
    const repo = new FakeApiKeyRepo();
    for (const label of ["one", "two"]) {
      await repo.create({ label, prefix: "sw_Same1", keyHash: hashApiKey(label), createdAt: T0 });
    }

    await expect(revokeApiKeyByPrefix(repo, clock, "sw_Same1")).rejects.toThrow(/2 active keys/);
    expect(repo.records.every((r) => r.revokedAt === undefined)).toBe(true);
  });

  it("names the ids of the clashing keys and says to use --id", async () => {
    const repo = new FakeApiKeyRepo();
    for (const label of ["one", "two"]) {
      await repo.create({ label, prefix: "sw_Same1", keyHash: hashApiKey(label), createdAt: T0 });
    }

    const attempt = revokeApiKeyByPrefix(repo, clock, "sw_Same1");

    await expect(attempt).rejects.toThrow(/--id/);
    await expect(attempt).rejects.toThrow(/1 \(one\)/);
    await expect(attempt).rejects.toThrow(/2 \(two\)/);
  });

  it("ignores keys that are already revoked", async () => {
    const { repo, keys } = await repoWithKeys("ci");
    const prefix = prefixOf(keys[0] ?? "");
    await revokeApiKeyByPrefix(repo, clock, prefix);

    await expect(revokeApiKeyByPrefix(repo, clock, prefix)).rejects.toThrow(/no active key/i);
  });

  it.each(["", "sw_", "sw_abc", "Ab3xYzQ1", "sw_Ab3xYzQ1extra", `sw_${"A".repeat(43)}`])(
    "rejects %j as a prefix, so a whole key is never accepted here",
    async (prefix) => {
      const { repo } = await repoWithKeys("ci");

      await expect(revokeApiKeyByPrefix(repo, clock, prefix)).rejects.toBeInstanceOf(ApiKeyError);
    },
  );
});

describe("listApiKeys", () => {
  it("lists every key oldest first with its status, active or revoked", async () => {
    const repo = new FakeApiKeyRepo();
    const later = new FixedClock(new Date(T0.getTime() + 60_000));
    await issueApiKey(repo, later, "newer");
    await issueApiKey(repo, clock, "older");
    await repo.revoke(repo.records[0]?.id ?? "", T0);

    const rows = await listApiKeys(repo);

    expect(rows.map((r) => [r.label, r.status])).toEqual([
      ["older", "active"],
      ["newer", "revoked"],
    ]);
  });

  it("carries id, prefix, created and last-used times", async () => {
    const repo = new FakeApiKeyRepo();
    const { prefix } = await issueApiKey(repo, clock, "ci");
    const used = new Date(T0.getTime() + 5_000);
    await repo.touch(repo.records[0]?.id ?? "", used);

    const [row] = await listApiKeys(repo);

    expect(row).toEqual({
      id: repo.records[0]?.id,
      label: "ci",
      prefix,
      createdAt: T0,
      lastUsedAt: used,
      status: "active",
    });
  });

  it("never carries the hash, so no caller can print it", async () => {
    const repo = new FakeApiKeyRepo();
    await issueApiKey(repo, clock, "ci");

    const rows = await listApiKeys(repo);

    expect(JSON.stringify(rows)).not.toContain(repo.records[0]?.keyHash ?? "missing");
    expect(rows[0]).not.toHaveProperty("keyHash");
  });
});

describe("revokeApiKeyById", () => {
  it("revokes exactly that key, even when another shares its prefix", async () => {
    const repo = new FakeApiKeyRepo();
    for (const label of ["one", "two"]) {
      await repo.create({ label, prefix: "sw_Same1", keyHash: hashApiKey(label), createdAt: T0 });
    }

    const revoked = await revokeApiKeyById(repo, clock, repo.records[1]?.id ?? "");

    expect(revoked.label).toBe("two");
    expect(repo.records[1]?.revokedAt).toEqual(T0);
    expect(repo.records[0]?.revokedAt).toBeUndefined();
  });

  it("refuses an id no key has", async () => {
    const repo = new FakeApiKeyRepo();

    await expect(revokeApiKeyById(repo, clock, "nope")).rejects.toThrow(/no key with the id/i);
  });

  it("refuses a key that is already revoked, and keeps the first revocation time", async () => {
    const repo = new FakeApiKeyRepo();
    await issueApiKey(repo, clock, "ci");
    const id = repo.records[0]?.id ?? "";
    await revokeApiKeyById(repo, clock, id);

    await expect(
      revokeApiKeyById(repo, new FixedClock(new Date(T0.getTime() + 1000)), id),
    ).rejects.toThrow(/already revoked/i);
    expect(repo.records[0]?.revokedAt).toEqual(T0);
  });
});
