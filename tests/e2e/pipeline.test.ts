import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, rmSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";

/**
 * Full pipeline: HTTP ingest -> outbox -> relay fan-out -> BullMQ -> worker ->
 * signed webhook received. Runs against the built services in each app's dist
 * directory and tools/receiver/dist, which is what CI builds before this suite.
 */

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const WORKER_ENTRY = path.join(REPO_ROOT, "apps/worker/dist/index.js");
const RECEIVER_ENTRY = path.join(REPO_ROOT, "tools/receiver/dist/index.js");

const RECEIVE_PORT = 15_020;
const RECEIVE_URL = `http://127.0.0.1:${RECEIVE_PORT}/hook`;
const WORKER_METRICS_PORT = 9_220;

const logFile = path.join(os.tmpdir(), `relay-pipeline-e2e-${randomUUID()}.jsonl`);
const producerId = randomUUID();
const producerToken = `rk_live_pipeline_${randomUUID().replace(/-/g, "")}`;
const eventId = randomUUID();

let receiver: ChildProcess | null = null;
let worker: ChildProcess | null = null;
let server: http.Server | null = null;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.killed) {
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

after(async () => {
  if (worker) await stopChild(worker);
  if (receiver) await stopChild(receiver);
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  }

  const jobs = await deliveriesQueue
    .getJobs(["waiting", "delayed", "active", "completed", "failed"])
    .catch(() => []);
  for (const job of jobs) {
    if (job?.data?.deliveryId) {
      const belongs = await query(
        "SELECT 1 FROM deliveries WHERE id = $1 AND event_id = $2",
        [job.data.deliveryId, eventId],
      ).catch(() => ({ rows: [] }));
      if (belongs.rows.length > 0) {
        await job.remove().catch(() => undefined);
      }
    }
  }

  await query(
    "DELETE FROM delivery_attempts WHERE delivery_id IN (SELECT id FROM deliveries WHERE event_id = $1)",
    [eventId],
  ).catch(() => undefined);
  await query("DELETE FROM deliveries WHERE event_id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM outbox WHERE event_id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM events WHERE id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM producer_users WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM endpoints WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM producers WHERE id = $1", [producerId]).catch(() => undefined);

  await deliveriesQueue.close().catch(() => undefined);
  await closePool().catch(() => undefined);
  rmSync(logFile, { force: true });
});

test(
  "an event ingested over HTTP is delivered once with a valid signature",
  { timeout: 150_000 },
  async () => {
    const { hashApiKey } = await import("../../apps/api/dist/lib/apiKeys.js");
    const { createApp } = await import("../../apps/api/dist/app.js");
    const { processOutboxBatch } = await import(
      "../../apps/relay/dist/fanout.js"
    );

    await query(
      "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
      [producerId, "pipeline-e2e", hashApiKey(producerToken)],
    );

    const handle = createApp();
    server = http.createServer(handle.app);
    server.listen(0);
    await once(server, "listening");
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const endpointResponse = await fetch(`${base}/v1/endpoints`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${producerToken}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        url: RECEIVE_URL,
        eventTypes: ["order.paid"],
      }),
    });
    assert.equal(endpointResponse.status, 201);
    const endpointBody = (await endpointResponse.json()) as { secret: string };

    receiver = spawn(process.execPath, [RECEIVER_ENTRY], {
      env: {
        ...process.env,
        RECEIVER_PORT: String(RECEIVE_PORT),
        RECEIVER_LOG_FILE: logFile,
        RECEIVER_VERIFY_SECRETS: endpointBody.secret,
        FAIL_RATE: "0",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForHttp(`http://127.0.0.1:${RECEIVE_PORT}/stats`, 20_000);

    worker = spawn(process.execPath, [WORKER_ENTRY], {
      env: {
        ...process.env,
        WORKER_METRICS_PORT: String(WORKER_METRICS_PORT),
        DELIVERY_TIMEOUT_MS: "5000",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForHttp(
      `http://127.0.0.1:${WORKER_METRICS_PORT}/metrics`,
      25_000,
    );

    const ingest = await fetch(`${base}/v1/events`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${producerToken}`,
        "content-type": "application/json",
        "idempotency-key": `pipeline-${eventId}`,
      },
      body: JSON.stringify({
        type: "order.paid",
        payload: { id: eventId, orderId: 4242 },
      }),
    });
    assert.equal(ingest.status, 202);
    const ingestBody = (await ingest.json()) as { id: string };
    assert.equal(ingestBody.id, eventId);

    const fanout = await processOutboxBatch(50, { eventIds: [eventId] });
    assert.equal(fanout.outboxRows, 1);
    assert.equal(fanout.deliveriesCreated, 1);
    assert.equal(fanout.jobsEnqueued, 1);

    const deadline = Date.now() + 60_000;
    let row: { status: string; attempt: number } | undefined;
    while (Date.now() < deadline) {
      const result = await query<{ status: string; attempt: number }>(
        "SELECT status::text AS status, attempt FROM deliveries WHERE event_id = $1",
        [eventId],
      );
      row = result.rows[0];
      if (row?.status === "succeeded") {
        break;
      }
      await delay(300);
    }
    assert.equal(row?.status, "succeeded", "delivery should succeed through the receiver");
    assert.equal(row?.attempt, 1);

    const attempts = await query<{ status_code: number | null }>(
      "SELECT status_code FROM delivery_attempts WHERE delivery_id IN (SELECT id FROM deliveries WHERE event_id = $1)",
      [eventId],
    );
    assert.equal(attempts.rows[0]?.status_code, 200);

    const stats = (await (
      await fetch(`http://127.0.0.1:${RECEIVE_PORT}/stats`)
    ).json()) as { accepted: number; duplicateDeliveries: number; rejected: number };
    assert.equal(stats.accepted, 1);
    assert.equal(stats.rejected, 0);
    assert.equal(stats.duplicateDeliveries, 0);

    const record = JSON.parse(
      readFileSync(logFile, "utf8").trim().split("\n")[0],
    ) as { verified: boolean; eventId?: string };
    assert.equal(record.verified, true, "receiver must verify the webhook signature");
    assert.equal(record.eventId, eventId);
  },
);
