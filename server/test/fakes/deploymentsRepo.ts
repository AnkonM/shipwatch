import type { DeploymentsRepo, InsertResult, NewDeployment } from "../../src/services/ports.js";

/** In-memory stand-in for the Mongo repository; `pingError` scripts a database outage. */
export class FakeDeploymentsRepo implements DeploymentsRepo {
  readonly rows: NewDeployment[] = [];
  pingError: Error | undefined;

  insert(fact: NewDeployment): Promise<InsertResult> {
    const existing = this.rows.findIndex((row) => row.idempotencyKey === fact.idempotencyKey);
    if (existing >= 0) return Promise.resolve({ id: String(existing), duplicate: true });
    this.rows.push(fact);
    return Promise.resolve({ id: String(this.rows.length - 1), duplicate: false });
  }

  repoForService(service: string): Promise<string | null> {
    return Promise.resolve(this.rows.find((row) => row.service === service)?.repo ?? null);
  }

  ping(): Promise<void> {
    return this.pingError ? Promise.reject(this.pingError) : Promise.resolve();
  }
}
