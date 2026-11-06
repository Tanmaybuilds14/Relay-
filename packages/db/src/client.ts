import pg from "pg";
import type { PoolClient, QueryResultRow, QueryResult } from "pg";
import { env } from "@relay/config";
import { createLogger } from "@relay/observability";
import { sslFromConnectionString } from "./dbUrl.js";

const { Pool } = pg;

const logger = createLogger("db");

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: env.DATABASE_POOL_SIZE,
  ssl: sslFromConnectionString(env.DATABASE_URL),
});

pool.on("error", (error) => {
  logger.error({ err: error }, "database pool error");
});

export { pool };

export function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  values?: unknown[],
): Promise<QueryResult<T>> {
  return pool.query<T>(text, values);
}

export async function withTransaction<T>(
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    try {
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  await pool.end();
}
