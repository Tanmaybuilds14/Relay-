import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import { encryptSecret } from "@relay/security";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const WORKER_ENTRY = path.join(REPO_ROOT, "apps", "worker", "dist", "index.js");
const RECEIVER_ENTRY = path.join(REPO_ROOT, "tools", "receiver", "dist", "index.js");

const RECEIVE_PORT = 15006;
const RECEIVE_URL = `http://127.0.0.1:${RECEIVE_PORT}/hook`;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startReceiver(failRate: string, secretHeaderValue: string, logFile: string): ChildProcess {
  return spawn(process.execPath, [RECEIVER_ENTRY], {
    env: {
      ...process.env,
      RECEIVER_PORT: String(RECEIVE_PORT),
      RECEIVER_LOG_FILE: logFile,
      FAIL_RATE: failRate,
      RECEIVER_VERIFY_SECRETS: secretHeaderValue,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function waitForHttp(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) {
        return;
      }
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(`timeout waiting for ${url}: ${String(lastError)}`);
}

async function pollUntil<T>(
  name: string,
  fn: () => Promise<T | undefined>,
  timeoutMs: number,
  stepMs = 250,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value !== undefined) {
        return value;
      }
    } catch (error) {
      lastError = error;
    }
    await delay(stepMs);
  }
  throw new Error(`timeout waiting for ${name}: ${String(lastError)}`);
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.killed === true) {
    return;
  }
  child.kill("SIGTERM");
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 10_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

const logFileFail = path.join(os.tmpdir(), `relay-worker-e2e-fail-${randomUUID()}.jsonl`);
const logFileHealthy = path.join(os.tmpdir(), `relay-worker-e2e-ok-${randomUUID()}.jsonl`);

const producerId = randomUUID();
const endpointId = randomUUID();
const eventId = randomUUID();
const deliveryId = randomUUID();
const plainSecret = `whsec_${randomUUID().replace(/-/g, "")}`;

let receiverFail: ChildProcess | null = null;
let receiverHealthy: ChildProcess | null = null;
let workerChild: ChildProcess | null = null;
let workerStderrTail = "";

after(async () => {
  if (workerChild) await stopChild(workerChild);
  if (receiverFail) await stopChild(receiverFail);
  if (receiverHealthy) await stopChild(receiverHealthy);

  await query("DELETE FROM delivery_attempts WHERE delivery_id = $1", [deliveryId]).catch(() => undefined);
  await query("DELETE FROM deliveries WHERE event_id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM events WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM outbox WHERE event_id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM endpoints WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM producers WHERE id = $1", [producerId]).catch(() => undefined);

  await deliveriesQueue.close().catch(() => undefined);
  await closePool().catch(() => undefined);

  for (const file of [logFileFail, logFileHealthy]) {
    try {
      rmSync(file, { force: true });
    } catch {
      // tmp file best-effort cleanup
    }
  }
});

test("worker retries failing endpoint to DLQ, then replay succeeds against healthy receiver", { timeout: 150_000 }, async () => {
  try {
    await runE2eFlow();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n--- worker/receiver stderr tail ---\n${workerStderrTail}`);
  }
});

async function runE2eFlow(): Promise<void> {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "worker-e2e", randomUUID()],
  );
  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret, active) VALUES ($1, $2, $3, $4, $5, true)",
    [endpointId, producerId, RECEIVE_URL, ["order.paid"], encryptSecret(plainSecret)],
  );
  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, $3, $4::jsonb)",
    [eventId, producerId, "order.paid", JSON.stringify({ orderId: 7 })],
  );
  await query(
    "INSERT INTO deliveries (id, event_id, endpoint_id) VALUES ($1, $2, $3)",
    [deliveryId, eventId, endpointId],
  );

  receiverFail = startReceiver("1", "", logFileFail);
  receiverFail.stderr?.on("data", (chunk: Buffer) => {
    workerStderrTail = `${workerStderrTail}${chunk.toString()}`.slice(-4000);
  });
  receiverFail.stdout?.on("data", (chunk: Buffer) => {
    workerStderrTail = `${workerStderrTail}${chunk.toString()}`.slice(-4000);
  });
  await waitForHttp(`http://127.0.0.1:${RECEIVE_PORT}/stats`, 15_000);

  workerChild = spawn(process.execPath, [WORKER_ENTRY], {
    env: {
      ...process.env,
      RETRY_SCHEDULE_MS: "100,200,300,400,500,600,700",
      MAX_ATTEMPTS: "8",
      DELIVERY_TIMEOUT_MS: "3000",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  workerChild.stderr?.on("data", (chunk: Buffer) => {
    workerStderrTail = `${workerStderrTail}${chunk.toString()}`.slice(-4000);
  });
  workerChild.stdout?.on("data", (chunk: Buffer) => {
    workerStderrTail = `${workerStderrTail}${chunk.toString()}`.slice(-4000);
  });
  await waitForHttp(`http://127.0.0.1:9102/metrics`, 20_000);

  await deliveriesQueue.add("deliver", { deliveryId, v: 1 }, { jobId: deliveryId });

  const parentUrl = new URL(process.env.DATABASE_URL ?? "");
  console.log(`[diag] parent db host/target=${parentUrl.host}${parentUrl.pathname}`);

  const deadRow = await pollUntil("delivery becomes dead", async () => {
    const result = await query<{ status: string; attempt: number; attempts_count: number }>(
      `SELECT d.status::text AS status, d.attempt,
              (SELECT COUNT(*) FROM delivery_attempts da WHERE da.delivery_id = d.id)::int AS attempts_count
         FROM deliveries d
        WHERE d.id = $1`,
      [deliveryId],
    );
    const row = result.rows[0];
    if (row && row.status === "dead") {
      return row;
    }
    if (!row) {
      console.log(`[diag] poll: NO ROW for delivery ${deliveryId}`);
      return undefined;
    }
    console.log(
      `[diag] poll: status=${row.status} attempt=${row.attempt} attempts_rows=${row.attempts_count}`,
    );
    return undefined;
  }, 60_000, 400);

  assert.equal(deadRow.attempts_count, 8, `expected 8 attempts, got ${deadRow.attempts_count}`);
  assert.equal(deadRow.attempt, 8);

  await stopChild(receiverFail);
  receiverFail = null;

  receiverHealthy = startReceiver("0", plainSecret, logFileHealthy);
  await waitForHttp(`http://127.0.0.1:${RECEIVE_PORT}/stats`, 15_000);

  await query(
    "UPDATE deliveries SET status = 'pending', attempt = 0, updated_at = now() WHERE id = $1",
    [deliveryId],
  );
  await deliveriesQueue.add(
    "deliver",
    { deliveryId, v: 1 },
    { jobId: `${deliveryId}:replay:${Date.now()}` },
  );

  const okRow = await pollUntil("delivery becomes succeeded on replay", async () => {
    const result = await query<{ status: string; attempt: number; attempts_count: number }>(
      `SELECT d.status::text AS status, d.attempt,
              (SELECT COUNT(*) FROM delivery_attempts da WHERE da.delivery_id = d.id)::int AS attempts_count
         FROM deliveries d
        WHERE d.id = $1`,
      [deliveryId],
    );
    const row = result.rows[0];
    if (row && row.status === "succeeded") {
      return row;
    }
    return undefined;
  }, 45_000, 300);

  assert.equal(okRow.attempts_count, 9, `expected 9 total attempts, got ${okRow.attempts_count}`);
  assert.equal(okRow.attempt, 1);

  const lastAttempt = await query<{ status_code: number | null }>(
    "SELECT status_code FROM delivery_attempts WHERE delivery_id = $1 ORDER BY number DESC LIMIT 1",
    [deliveryId],
  );
  assert.equal(lastAttempt.rows[0]?.status_code, 200);

  const accepted = readFileSync(logFileHealthy, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0);
  assert.ok(accepted.length >= 1, "replay webhook should be accepted and logged by receiver");
}
