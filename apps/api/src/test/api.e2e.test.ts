import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import { generateApiKey, hashApiKey } from "../lib/apiKeys.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const API_ENTRY = path.join(REPO_ROOT, "apps", "api", "dist", "index.js");

const API_PORT = 3141;
const API_METRICS_PORT = 9110;
const BASE = `http://127.0.0.1:${API_PORT}`;

const producerId = randomUUID();
const apiToken = generateApiKey();

let apiChild: ChildProcess | null = null;
let apiStderrTail = "";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitHttp(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await wait(250);
  }
  throw new Error(`timeout waiting for ${url}: ${String(lastError)}`);
}

after(async () => {
  if (apiChild) {
    apiChild.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        apiChild?.kill("SIGKILL");
        resolve();
      }, 10_000);
      apiChild?.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  await query("DELETE FROM outbox WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1)", [producerId]).catch(() => undefined);
  await query("DELETE FROM events WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM producers WHERE id = $1", [producerId]).catch(() => undefined);

  await deliveriesQueue.close().catch(() => undefined);
  await closePool().catch(() => undefined);
});

test("a real API process authenticates, ingests idempotently and serves reads", { timeout: 90_000 }, async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "api-e2e-process", hashApiKey(apiToken)],
  );

  apiChild = spawn(process.execPath, [API_ENTRY], {
    env: { ...process.env, API_PORT: String(API_PORT), API_METRICS_PORT: String(API_METRICS_PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  apiChild.stderr?.on("data", (chunk: Buffer) => {
    apiStderrTail = `${apiStderrTail}${chunk.toString()}`.slice(-4000);
  });

  await waitHttp(`${BASE}/healthz`, 30_000).catch((error: unknown) => {
    throw new Error(`${String(error)}\n--- api stderr tail ---\n${apiStderrTail}`);
  });

  const unauthorized = await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { authorization: "Bearer rk_live_invalid-key-example-000", "content-type": "application/json" },
    body: JSON.stringify({ type: "test.type", payload: {} }),
  });
  assert.equal(unauthorized.status, 401);

  const readyz = await fetch(`${BASE}/readyz`);
  assert.equal(readyz.status, 200);

  const key = `e2e-${randomUUID()}`;
  const body = { type: "test.type", payload: { n: 1 } };

  const first = await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiToken}`, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify(body),
  });
  assert.equal(first.status, 202);
  const firstJson = (await first.json()) as { id: string };
  assert.equal(typeof firstJson.id, "string");

  const second = await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiToken}`, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify(body),
  });
  assert.equal(second.status, 200);
  const secondJson = (await second.json()) as { id: string };
  assert.equal(secondJson.id, firstJson.id, "idempotent replay must return the same event id");

  const eventRows = await query<{ c: number }>(
    "SELECT COUNT(*)::int AS c FROM events WHERE producer_id = $1 AND idempotency_key = $2",
    [producerId, key],
  );
  assert.equal(eventRows.rows[0].c, 1, "exactly one event row recorded");

  const outboxRow = await query<{ c: number }>(
    "SELECT COUNT(*)::int AS c FROM outbox WHERE event_id = $1",
    [firstJson.id],
  );
  assert.equal(outboxRow.rows[0].c, 1, "ingest writes the outbox row for relay");

  const missingType = await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiToken}`, "content-type": "application/json" },
    body: JSON.stringify({ payload: {} }),
  });
  assert.equal(missingType.status, 400, "missing type must be rejected");

  const metrics = await (await fetch(`http://127.0.0.1:${API_METRICS_PORT}/metrics`)).text();
  assert.ok(metrics.includes("relay_events_ingested_total"), "api process should expose its metrics");
});
