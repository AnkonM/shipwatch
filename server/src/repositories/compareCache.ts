import { Schema, type Connection, type Model } from "mongoose";
import type { CompareResult, RawCommit } from "../domain/types.js";
import type { Clock, CompareCache } from "../services/ports.js";
import { DuplicateError } from "../services/ports.js";
import { mapDuplicateKeyError } from "./deployments.js";

/** docs/03: at most 250 commits are kept; the real total is stored beside them. */
const MAX_COMMITS = 250;

interface CompareDoc extends CompareResult {
  repo: string;
  base: string;
  head: string;
  fetchedAt: Date;
}

const commitSchema = new Schema<RawCommit>(
  {
    sha: { type: String, required: true },
    // Not `required`: Mongoose rejects "", and the gateway falls back to "" when GitHub leaves a
    // field out. A rejected write would mean that pair is never cached.
    message: { type: String, default: "" },
    author: { type: String, default: "" },
    date: { type: String, default: "" },
    url: { type: String, required: true },
  },
  { _id: false },
);

const compareSchema = new Schema<CompareDoc>(
  {
    repo: { type: String, required: true },
    base: { type: String, required: true },
    head: { type: String, required: true },
    status: { type: String, enum: ["ahead", "behind", "identical", "diverged"], required: true },
    aheadBy: { type: Number, required: true },
    behindBy: { type: Number, required: true },
    totalCommits: { type: Number, required: true },
    commits: { type: [commitSchema], default: [] },
    fetchedAt: { type: Date, required: true },
  },
  { collection: "comparecache", versionKey: false },
);

// docs/03 and ADR-0005: one answer per (repo, base, head), kept forever.
compareSchema.index({ repo: 1, base: 1, head: 1 }, { unique: true });

export class MongoCompareCache implements CompareCache {
  private readonly model: Model<CompareDoc>;

  constructor(
    connection: Connection,
    private readonly clock: Clock,
  ) {
    const existing = connection.models.CompareCache as Model<CompareDoc> | undefined;
    this.model = existing ?? connection.model<CompareDoc>("CompareCache", compareSchema);
  }

  /** Creates the documented index if missing. Never drops one. */
  async createIndexes(): Promise<void> {
    await this.model.createIndexes();
  }

  async get(repo: string, base: string, head: string): Promise<CompareResult | null> {
    const doc = await this.model.findOne({ repo, base, head }).lean();
    if (!doc) return null;
    return {
      status: doc.status,
      aheadBy: doc.aheadBy,
      behindBy: doc.behindBy,
      totalCommits: doc.totalCommits,
      commits: doc.commits,
    };
  }

  async put(repo: string, base: string, head: string, result: CompareResult): Promise<void> {
    try {
      await this.model.create({
        repo,
        base,
        head,
        ...result,
        commits: result.commits.slice(0, MAX_COMMITS),
        fetchedAt: this.clock.now(),
      });
    } catch (err) {
      // Whoever wrote first wins; commits are immutable, so the two answers are the same anyway.
      if (mapDuplicateKeyError(err) instanceof DuplicateError) return;
      throw err;
    }
  }
}
