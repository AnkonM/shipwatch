import type { DeploymentFact } from "@shipwatch/shared";
import type { DeploymentsRepo, InsertResult, NewDeployment } from "../../src/services/ports.js";

function toFact(row: NewDeployment, index: number): DeploymentFact {
  return {
    id: String(index).padStart(6, "0"),
    environment: row.environment,
    sha: row.sha,
    status: row.status,
    deployedAt: row.deployedAt,
    ...(row.version !== undefined && { version: row.version }),
    ...(row.deployedBy !== undefined && { deployedBy: row.deployedBy }),
  };
}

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

  listServices(): Promise<{ name: string; repo: string }[]> {
    const names = [...new Set(this.rows.map((row) => row.service))].sort();
    return Promise.resolve(
      names.map((name) => ({ name, repo: this.rows.find((r) => r.service === name)?.repo ?? "" })),
    );
  }

  environments(): Promise<string[]> {
    return Promise.resolve([...new Set(this.rows.map((row) => row.environment))]);
  }

  recentByService(service: string, since: Date): Promise<DeploymentFact[]> {
    return Promise.resolve(
      this.rows
        .map(toFact)
        .filter((_, i) => this.rows[i]?.service === service)
        .filter((fact) => fact.deployedAt.getTime() >= since.getTime()),
    );
  }

  recentAll(since: Date, until: Date): Promise<(DeploymentFact & { service: string })[]> {
    return Promise.resolve(
      this.rows
        .map((row, i) => ({ ...toFact(row, i), service: row.service }))
        .filter(
          (fact) =>
            fact.deployedAt.getTime() >= since.getTime() &&
            fact.deployedAt.getTime() <= until.getTime(),
        ),
    );
  }

  latestSuccessByEnvironment(service: string): Promise<DeploymentFact[]> {
    const latest = new Map<string, DeploymentFact>();
    this.rows.forEach((row, i) => {
      if (row.service !== service || row.status !== "success") return;
      const fact = toFact(row, i);
      const best = latest.get(fact.environment);
      const newer =
        best === undefined ||
        fact.deployedAt.getTime() > best.deployedAt.getTime() ||
        (fact.deployedAt.getTime() === best.deployedAt.getTime() && fact.id > best.id);
      if (newer) latest.set(fact.environment, fact);
    });
    return Promise.resolve([...latest.values()]);
  }

  ping(): Promise<void> {
    return this.pingError ? Promise.reject(this.pingError) : Promise.resolve();
  }
}
