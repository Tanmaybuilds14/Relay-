import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../../../..");
const RELAY_ENTRY = path.join(REPO_ROOT, "apps", "relay", "dist", "index.js");
const METRICS_PORT = 9111;

const producerId = randomUUID();
const endpointId = randomUUID();
const eventId = randomUUID();
const eventId2 = randomUUID();

let deliveryId: string | null = null;
let relayChild: ChildProcess | null = null;
let relayStderrTail = "";

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollUntil<T>(
  fn: () => Promise<T | undefined>,
  timeoutMs: number,
  stepMs = 250,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value !== undefined) return value;
    } catch (error) {
      relayStderrTail = `${relayStderrTail}\n${String(error)}`.slice(-4000);
    }
    await wait(stepMs);
  }
  return undefined;
}

after(async () => {
  if (relayChild) {
    relayChild.kill("SIGTERM");
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        relayChild?.kill("SIGKILL");
        resolve();
      }, 10_000);
      relayChild?.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  for (const id of [eventId, eventId2]) {
    if (!id) continue;
    if (deliveryId) {
      await deliveriesQueue.getJob(deliveryId).then((job) => job?.remove()).catch(() => undefined);
    }
    await query("DELETE FROM delivery_attempts WHERE delivery_id IN (SELECT id FROM deliveries WHERE event_id = $1)", [id]).catch(() => undefined);
    await query("DELETE FROM deliveries WHERE event_id = $1", [id]).catch(() => undefined);
    await query("DELETE FROM outbox WHERE event_id = $1", [id]).catch(() => undefined);
    await query("DELETE FROM events WHERE id = $1", [id]).catch(() => undefined);
  }
  await query("DELETE FROM endpoints WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM producers WHERE id = $1", [producerId]).catch(() => undefined);

  await deliveriesQueue.close().catch(() => undefined);
  await closePool().catch(() => undefined);
});

test("a running relay process fans out outbox rows to the queue", { timeout: 90_000 }, async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "relay-e2e-process", randomUUID()],
  );
  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret, active) VALUES ($1, $2, $3, $4, $5, true)",
    [endpointId, producerId, "https://example.com/hook", ["order.created"], "test-secret"],
  );

  relayChild = spawn(process.execPath, [RELAY_ENTRY], {
    env: { ...process.env, RELAY_POLL_MS: "200", RELAY_METRICS_PORT: String(METRICS_PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  relayChild.stderr?.on("data", (chunk: Buffer) => {
    relayStderrTail = `${relayStderrTail}${chunk.toString()}`.slice(-4000);
  });

  const metricsReady = await pollUntil(async () => {
    const response = await fetch(`http://127.0.0.1:${METRICS_PORT}/metrics`, { signal: AbortSignal.timeout(1500) });
    return response.ok ? true : undefined;
  }, 20_000);
  assert.ok(metricsReady, "relay metrics endpoint should come up:\n" + relayStderrTail);

  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, $3, $4::jsonb)",
    [eventId, producerId, "order.created", JSON.stringify({ orderId: 1 })],
  );
  await query("INSERT INTO outbox (event_id) VALUES ($1)", [eventId]);

  const rows = await pollUntil(async () => {
    const result = await query<{ id: string; endpoint_id: string; status: string; attempt: number }>(
      "SELECT id, endpoint_id, status::text AS status, attempt FROM deliveries WHERE event_id = $1",
      [eventId],
    );
    const row = result.rows[0];
    if (row) return row;
    return undefined;
  }, 20_000, 300);

  assert.ok(rows, "relay should create a delivery row for the subscribed endpoint:\n" + relayStderrTail);
  assert.equal(rows.endpoint_id, endpointId);
  assert.equal(rows.status, "pending");
  assert.equal(rows.attempt, 0);
  deliveryId = rows.id;

  const job = await deliveriesQueue.getJob(rows.id);
  assert.ok(job, "relay should enqueue a BullMQ job keyed by the delivery id");

  const outboxRow = await query<{ sent_at: Date | null }>(
    "SELECT sent_at FROM outbox WHERE event_id = $1",
    [eventId],
  );
  assert.ok(outboxRow.rows[0]?.sent_at, "outbox row should be marked sent after fan-out");

  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, $3, $4::jsonb)",
    [eventId2, producerId, "order.refunded", JSON.stringify({ orderId: 2 })],
  );
  await query("INSERT INTO outbox (event_id) VALUES ($1)", [eventId2]);

  const rows2 = await pollUntil(async () => {
    const result = await query<{ id: string }>(
      "SELECT id FROM deliveries WHERE event_id = $1",
      [eventId2],
    );
    return result.rows[0];
  }, 20_000, 300);
  assert.equal(rows2, undefined, "unsubscribed event type must not create a delivery row");

  process.exitCode = 0;
});
