import { randomUUID } from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import type { Connection } from "mongoose";
import { createMongoConnection } from "../src/repositories/mongo.js";

export interface TestDatabase {
  connection: Connection;
  /** Drops this file's database and stops the memory server, if one was started. */
  close(): Promise<void>;
}

/**
 * A fresh, empty database for one test file. Uses MONGO_URL when set (CI's Mongo service);
 * otherwise starts an in-memory mongod. Each call gets its own database name, so test files
 * running in parallel against the same server never see each other's data.
 */
export async function openTestDatabase(): Promise<TestDatabase> {
  const memory = process.env.MONGO_URL ? undefined : await MongoMemoryServer.create();
  const url = process.env.MONGO_URL ?? memory?.getUri() ?? "";
  const connection = createMongoConnection(url, { dbName: `shipwatch_test_${randomUUID()}` });
  await connection.asPromise();

  return {
    connection,
    async close() {
      await connection.dropDatabase();
      await connection.close();
      await memory?.stop();
    },
  };
}
