import { Schema, type Connection, type Model } from "mongoose";
import type { ApiKeyRecord, ApiKeyRepo, NewApiKey } from "../services/ports.js";

interface ApiKeyDoc extends NewApiKey {
  lastUsedAt?: Date;
  revokedAt?: Date;
}

const apiKeySchema = new Schema<ApiKeyDoc>(
  {
    label: { type: String, required: true },
    prefix: { type: String, required: true },
    keyHash: { type: String, required: true },
    createdAt: { type: Date, required: true },
    lastUsedAt: { type: Date },
    revokedAt: { type: Date },
  },
  { collection: "apikeys", versionKey: false },
);

// docs/03: the hash is what is looked up on every request, and no two keys may share one.
apiKeySchema.index({ keyHash: 1 }, { unique: true });

const OBJECT_ID = /^[0-9a-f]{24}$/i;

type StoredApiKey = ApiKeyDoc & { _id: { toString(): string } };

function toRecord(doc: StoredApiKey): ApiKeyRecord {
  return {
    id: doc._id.toString(),
    label: doc.label,
    prefix: doc.prefix,
    keyHash: doc.keyHash,
    createdAt: doc.createdAt,
    lastUsedAt: doc.lastUsedAt,
    revokedAt: doc.revokedAt,
  };
}

export class MongoApiKeyRepo implements ApiKeyRepo {
  private readonly model: Model<ApiKeyDoc>;

  constructor(connection: Connection) {
    const existing = connection.models.ApiKey as Model<ApiKeyDoc> | undefined;
    this.model = existing ?? connection.model<ApiKeyDoc>("ApiKey", apiKeySchema);
  }

  /** Creates the documented index if missing. Never drops one. */
  async createIndexes(): Promise<void> {
    await this.model.createIndexes();
  }

  async create(key: NewApiKey): Promise<{ id: string }> {
    const doc = await this.model.create(key);
    return { id: doc._id.toString() };
  }

  async findActiveByHash(hash: string): Promise<ApiKeyRecord | null> {
    // `revokedAt: null` matches a missing field too, which is how an active key is stored.
    const doc = await this.model.findOne({ keyHash: hash, revokedAt: null }).lean();
    return doc ? toRecord(doc) : null;
  }

  async list(): Promise<ApiKeyRecord[]> {
    const docs = await this.model.find({}).sort({ createdAt: 1, _id: 1 }).lean();
    return docs.map((doc) => toRecord(doc));
  }

  async findById(id: string): Promise<ApiKeyRecord | null> {
    // A malformed id is "not found", not a CastError that would surface as a driver failure.
    if (!OBJECT_ID.test(id)) return null;
    const doc = await this.model.findById(id).lean();
    return doc ? toRecord(doc) : null;
  }

  async findActiveByPrefix(prefix: string): Promise<ApiKeyRecord[]> {
    const docs = await this.model.find({ prefix, revokedAt: null }).lean();
    return docs.map(toRecord);
  }

  async touch(id: string, at: Date): Promise<void> {
    await this.model.updateOne({ _id: id }, { $set: { lastUsedAt: at } });
  }

  async revoke(id: string, at: Date): Promise<void> {
    await this.model.updateOne({ _id: id, revokedAt: null }, { $set: { revokedAt: at } });
  }
}
