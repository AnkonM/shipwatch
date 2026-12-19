import type { CompareResult } from "../../src/domain/types.js";
import type { CompareCache } from "../../src/services/ports.js";

/** In-memory stand-in for the Mongo cache; the two errors script a failing cache. */
export class InMemoryCompareCache implements CompareCache {
  readonly entries = new Map<string, CompareResult>();
  getError: Error | undefined;
  putError: Error | undefined;
  puts = 0;

  get(repo: string, base: string, head: string): Promise<CompareResult | null> {
    if (this.getError) return Promise.reject(this.getError);
    return Promise.resolve(this.entries.get(`${repo}|${base}|${head}`) ?? null);
  }

  put(repo: string, base: string, head: string, result: CompareResult): Promise<void> {
    this.puts += 1;
    if (this.putError) return Promise.reject(this.putError);
    this.entries.set(`${repo}|${base}|${head}`, result);
    return Promise.resolve();
  }
}
