import type { ApiKeyRecord, ApiKeyRepo, NewApiKey } from "../../src/services/ports.js";

/** In-memory stand-in for the Mongo API key repository. */
export class FakeApiKeyRepo implements ApiKeyRepo {
  readonly records: ApiKeyRecord[] = [];
  /** Scripts a failing `touch`, to prove it never fails a request. */
  touchError: Error | undefined;
  /** How many times `touch` was called, to prove a write was skipped. */
  touchCalls = 0;

  create(key: NewApiKey): Promise<{ id: string }> {
    const id = String(this.records.length + 1);
    this.records.push({ id, ...key });
    return Promise.resolve({ id });
  }

  findActiveByHash(hash: string): Promise<ApiKeyRecord | null> {
    const found = this.records.find((r) => r.keyHash === hash && r.revokedAt === undefined);
    return Promise.resolve(found ?? null);
  }

  list(): Promise<ApiKeyRecord[]> {
    // Oldest first, like the Mongo repository.
    return Promise.resolve(
      [...this.records].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
    );
  }

  findById(id: string): Promise<ApiKeyRecord | null> {
    return Promise.resolve(this.records.find((r) => r.id === id) ?? null);
  }

  findActiveByPrefix(prefix: string): Promise<ApiKeyRecord[]> {
    return Promise.resolve(
      this.records.filter((r) => r.prefix === prefix && r.revokedAt === undefined),
    );
  }

  touch(id: string, at: Date): Promise<void> {
    this.touchCalls += 1;
    if (this.touchError) return Promise.reject(this.touchError);
    const record = this.records.find((r) => r.id === id);
    if (record) record.lastUsedAt = at;
    return Promise.resolve();
  }

  revoke(id: string, at: Date): Promise<void> {
    const record = this.records.find((r) => r.id === id);
    if (record) record.revokedAt = at;
    return Promise.resolve();
  }
}
