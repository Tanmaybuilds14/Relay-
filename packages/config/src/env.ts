import { existsSync } from "fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

function envFileCandidates(): string[] {
  const candidates: string[] = [];
  try {
    candidates.push(fileURLToPath(new URL("../../../.env", import.meta.url)));
  } catch {
    // Bundled server code (for example the Next dashboard) can hand
    // fileURLToPath a URL instance from another realm. The cwd-relative
    // candidates below cover the repo root and each workspace package.
  }
  candidates.push(
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
    path.resolve(process.cwd(), "../.env"),
  );
  return [...new Set(candidates)];
}

for (const candidate of envFileCandidates()) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate });
    break;
  }
}

const port = z.coerce.number().int().min(1).max(65535);
const positiveInt = z.coerce.number().int().positive();

const booleanString = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

function isBase64Key(value: string): boolean {
  return Buffer.from(value, "base64").length === 32;
}

export const envSchema = z.object({
  DATABASE_URL: z
    .string()
    .refine(
      (value) =>
        value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "must be a postgresql:// connection string",
    ),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),

  REDIS_URL: z
    .string()
    .refine(
      (value) => value.startsWith("redis://") || value.startsWith("rediss://"),
      "must be a redis:// or rediss:// URL",
    ),

  MIGRATION_DATABASE_URL: z
    .string()
    .refine(
      (value) =>
        value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "must be a postgresql:// connection string",
    )
    .optional(),

  API_PORT: port.default(3000),
  API_KEY_PEPPER: z.string().min(32, "must be at least 32 characters"),
  SECRETS_ENCRYPTION_KEY: z
    .string()
    .refine(isBase64Key, "must be base64-encoded 32 bytes (AES-256 key)"),
  RATE_LIMIT_PER_MIN: positiveInt.default(600),

  RELAY_POLL_MS: positiveInt.default(250),
  RELAY_BATCH: positiveInt.max(1000).default(100),

  WORKER_CONCURRENCY: positiveInt.max(500).default(20),
  PER_ENDPOINT_CONCURRENCY: positiveInt.max(100).default(5),
  DELIVERY_TIMEOUT_MS: positiveInt.default(10000),
  MAX_ATTEMPTS: positiveInt.max(50).default(8),
  BREAKER_FAILURE_THRESHOLD: positiveInt.default(10),
  BREAKER_COOLDOWN_MS: positiveInt.default(60000),

  ALLOW_PRIVATE_TARGETS: booleanString,

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),

  API_METRICS_PORT: port.default(9100),
  RELAY_METRICS_PORT: port.default(9101),
  WORKER_METRICS_PORT: port.default(9102),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment variables:\n${details}`);
  }
  return parsed.data;
}

export const env = loadEnv();