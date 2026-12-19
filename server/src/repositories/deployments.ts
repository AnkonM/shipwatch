import type { DeploymentFact } from "@shipwatch/shared";
import mongoose, { Schema, type Connection, type Model } from "mongoose";
import {
  DuplicateError,
  type DeploymentsRepo,
  type InsertResult,
  type NewDeployment,
} from "../services/ports.js";

const deploymentSchema = new Schema<NewDeployment>(
  {
    service: { type: String, required: true },
    repo: { type: String, required: true },
    environment: { type: String, required: true },
    sha: { type: String, required: true },
    version: { type: String },
    status: { type: String, enum: ["success", "failed"], required: true },
    deployedAt: { type: Date, required: true },
    receivedAt: { type: Date, required: true },
    deployedBy: { type: String },
    idempotencyKey: { type: String, required: true },
  },
  { collection: "deployments", versionKey: false },
);

// docs/03. Changing these needs sign-off (AGENTS.md "Ask before you…").
deploymentSchema.index({ idempotencyKey: 1 }, { unique: true });
deploymentSchema.index({ service: 1, environment: 1, deployedAt: -1 });
deploymentSchema.index({ deployedAt: -1 });

const DUPLICATE_KEY = 11000;

/** Turns a unique-index violation into a DuplicateError; returns any other error unchanged. */
export function mapDuplicateKeyError(err: unknown): unknown {
  const code = typeof err === "object" && err !== null && "code" in err ? err.code : undefined;
  return code === DUPLICATE_KEY ? new DuplicateError({ cause: err }) : err;
}

interface StoredDeployment extends NewDeployment {
  _id: { toString(): string };
}

/** The domain's view of a stored event: no repo, receive time or idempotency key. */
function toFact(doc: StoredDeployment): DeploymentFact {
  return {
    id: doc._id.toString(),
    environment: doc.environment,
    sha: doc.sha,
    status: doc.status,
    deployedAt: doc.deployedAt,
    ...(doc.version != null && { version: doc.version }),
    ...(doc.deployedBy != null && { deployedBy: doc.deployedBy }),
  };
}

export class MongoDeploymentsRepo implements DeploymentsRepo {
  private readonly model: Model<NewDeployment>;

  constructor(private readonly connection: Connection) {
    const existing = connection.models.Deployment as Model<NewDeployment> | undefined;
    this.model = existing ?? connection.model<NewDeployment>("Deployment", deploymentSchema);
  }

  /** Creates the documented indexes if missing. Never drops one (unlike syncIndexes). */
  async createIndexes(): Promise<void> {
    await this.model.createIndexes();
  }

  async insert(fact: NewDeployment): Promise<InsertResult> {
    try {
      return { id: await this.insertOrThrow(fact), duplicate: false };
    } catch (err) {
      if (!(err instanceof DuplicateError)) throw err;
      // The unique index decided the race; whoever lost reads the winner's id.
      const filter = { idempotencyKey: fact.idempotencyKey };
      const stored = await this.model.findOne(filter, { _id: 1 }).lean();
      if (!stored) throw err;
      return { id: stored._id.toString(), duplicate: true };
    }
  }

  async repoForService(service: string): Promise<string | null> {
    // Every later event must match this repo (ingest answers 409 otherwise), so the oldest
    // insert is the pin. ObjectIds grow with insertion time.
    const first = await this.model.findOne({ service }, { repo: 1 }).sort({ _id: 1 }).lean();
    return first?.repo ?? null;
  }

  private async distinctStrings(field: "service" | "environment"): Promise<string[]> {
    const values: unknown[] = await this.model.distinct(field);
    return values.filter((value): value is string => typeof value === "string");
  }

  async listServices(): Promise<{ name: string; repo: string }[]> {
    const names = await this.distinctStrings("service");
    const services = await Promise.all(
      names.map(async (name) => ({ name, repo: (await this.repoForService(name)) ?? "" })),
    );
    return services.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  async environments(): Promise<string[]> {
    return this.distinctStrings("environment");
  }

  async recentByService(service: string, since: Date): Promise<DeploymentFact[]> {
    const docs = await this.model.find({ service, deployedAt: { $gte: since } }).lean();
    return docs.map(toFact);
  }

  async recentAll(since: Date, until: Date): Promise<(DeploymentFact & { service: string })[]> {
    const docs = await this.model.find({ deployedAt: { $gte: since, $lte: until } }).lean();
    return docs.map((doc) => ({ ...toFact(doc), service: doc.service }));
  }

  async latestSuccessByEnvironment(service: string): Promise<DeploymentFact[]> {
    // Sorted like deriveTimeline orders events (time, then id), so the first of each group is the
    // event the timeline would call live.
    const docs = await this.model
      .aggregate<StoredDeployment>([
        { $match: { service, status: "success" } },
        { $sort: { environment: 1, deployedAt: -1, _id: -1 } },
        { $group: { _id: "$environment", doc: { $first: "$$ROOT" } } },
        { $replaceRoot: { newRoot: "$doc" } },
        { $sort: { environment: 1 } },
      ])
      .exec();
    return docs.map(toFact);
  }

  async ping(): Promise<void> {
    const db = this.connection.db;
    if (this.connection.readyState !== mongoose.ConnectionStates.connected || !db) {
      throw new Error("Mongo is not connected");
    }
    await db.admin().ping();
  }

  private async insertOrThrow(fact: NewDeployment): Promise<string> {
    try {
      const doc = await this.model.create(fact);
      return doc._id.toString();
    } catch (err) {
      throw mapDuplicateKeyError(err);
    }
  }
}
