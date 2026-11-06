import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import pg from "pg";
import { env } from "@relay/config";
import { createLogger } from "@relay/observability";
import { sslFromConnectionString } from "./dbUrl.js";

const { Client } = pg;

const logger = createLogger("migrate");

const migrationsDir = fileURLToPath(
  new URL("../sql/migrations/", import.meta.url),
);

const trackedMigrations = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    filename text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`;

export async function runMigrations(): Promise<string[]> {
  const connectionString = env.MIGRATION_DATABASE_URL ?? env.DATABASE_URL;
  const client = new Client({
    connectionString,
    ssl: sslFromConnectionString(connectionString),
  });
  await client.connect();
  try {
    await client.query(trackedMigrations);

    const files = (await readdir(migrationsDir))
      .filter((file) => file.endsWith(".sql"))
      .sort();

    const appliedRows = await client.query<{ filename: string }>(
      "SELECT filename FROM schema_migrations",
    );
    const appliedFiles = new Set(appliedRows.rows.map((row) => row.filename));
    const pending = files.filter((file) => !appliedFiles.has(file));

    for (const file of pending) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query(
          "INSERT INTO schema_migrations (filename) VALUES ($1)",
          [file],
        );
        await client.query("COMMIT");
        logger.info({ migration: file }, "applied");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      }
    }

    return pending;
  } finally {
    await client.end();
  }
}

const isMainScript = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase() ===
    import.meta.url.toLowerCase()
  : false;

if (isMainScript) {
  try {
    const applied = await runMigrations();
    logger.info({ applied }, "migrations complete");
    process.exit(0);
  } catch (error) {
    logger.error({ err: error }, "migrations failed");
    process.exit(1);
  }
}
