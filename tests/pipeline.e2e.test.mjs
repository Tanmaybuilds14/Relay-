import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { closePool, query } from "@relay/db";

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, "..");
const RECEIVER_PORT = 15015;
const API_PORT = 3141;
const API_METRICS_PORT = 9110;
const RELAY_METRICS_PORT = 9111;
const WORKER_METRICS_PORT = 9112;
const BASE = `http://127.0.0.1:${API_PORT}`;
const RECEIVER_URL = `http://127.0.0.1:${RECEIVER_PORT}/hook`;

let apiChild = null;
let relayChild = null;
let workerChild = null;
let receiverChild = null;
let plainSecret = null;
let producerId = null;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await delay(300);
  }
  throw new Error(`timeout waiting for ${label || url}: ${String(lastError)}`);
}

function spawnService(args, extraEnv, name) {
  const child = spawn(process.execPath, args, {
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
    cwd: REPO_ROOT,
  });
  child.stderr?.on("data", (chunk) => console.error(`[${name} ERR] ${String(chunk).trim()}`.slice(0, 300)));
  return child;
}

async function stopChild(child) {
  if (!child) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => {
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
  await stopChild(workerChild);
  await stopChild(relayChild);
  await stopChild(apiChild);
  await stopChild(receiverChild);

  if (producerId) {
    await query("DELETE FROM delivery_attempts WHERE delivery_id IN (SELECT id FROM deliveries WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1))", [producerId]).catch(() => undefined);
    await query("DELETE FROM deliveries WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1)", [producerId]).catch(() => undefined);
    await query("DELETE FROM outbox WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1)", [producerId]).catch(() => undefined);
    await query("DELETE FROM events WHERE producer_id = $1", [producerId]).catch(() => undefined);
    await query("DELETE FROM endpoints WHERE producer_id = $1", [producerId]).catch(() => undefined);
    await query("DELETE FROM producers WHERE id = $1", [producerId]).catch(() => undefined);
  }

  await closePool().catch(() => undefined);
});

test("seeded producer event flows through api -> relay -> worker -> receiver end to end", { timeout: 180_000 }, async () => {
  const logFile = path.join(os.tmpdir(), `pipeline-e2e-${randomUUID()}.jsonl`);

  // 1. seed producer + endpoint through the real seed script (capturing secret + key)
  const seedPath = path.join(REPO_ROOT, "apps", "api", "dist", "scripts", "seed.js");
  let seedOut = "";
  let seedExit = null;
  {
    const seedChild = spawnService([seedPath, "Pipeline E2E"], { RECEIVER_URL }, "seed");
    seedChild.stdout?.on("data", (chunk) => { seedOut += String(chunk); });
    seedExit = await new Promise((resolve) => {
      seedChild.once("exit", (code) => resolve(code));
      setTimeout(() => resolve(-1), 20_000);
    });
  }
  assert.equal(seedExit, 0, "seed script must succeed");
  producerId = seedOut.match(/producer\s+([0-9a-f-]{36})/)?.[1];
  const apiKey = seedOut.match(/api key\s+(rk_live_\S+)/)?.[1];
  plainSecret = seedOut.match(/endpoint secret\s+(whsec_\S+)/)?.[1];
  assert.ok(producerId, "seed printed a producer id");
  assert.ok(apiKey, "seed printed an api key");
  assert.ok(plainSecret, "seed printed the endpoint secret");

  // 2. receiver with signature verification on
  const logFileFullPath = logFile;
  receiverChild = spawnService(
    [path.join(REPO_ROOT, "tools", "receiver", "dist", "index.js")],
    {
      RECEIVER_PORT: String(RECEIVER_PORT),
      RECEIVER_LOG_FILE: logFileFullPath,
      FAIL_RATE: "0",
      RECEIVER_VERIFY_SECRETS: plainSecret,
    },
    "receiver",
  );
  await waitForHttp(`http://127.0.0.1:${RECEIVER_PORT}/stats`, 20_000, "receiver");

  // 3. the three services on isolated ports
  apiChild = spawnService(
    [path.join(REPO_ROOT, "apps", "api", "dist", "index.js")],
    { API_PORT: String(API_PORT), API_METRICS_PORT: String(API_METRICS_PORT) },
    "api",
  );
  relayChild = spawnService(
    [path.join(REPO_ROOT, "apps", "relay", "dist", "index.js")],
    { RELAY_METRICS_PORT: String(RELAY_METRICS_PORT), RELAY_POLL_MS: "200" },
    "relay",
  );
  workerChild = spawnService(
    [path.join(REPO_ROOT, "apps", "worker", "dist", "index.js")],
    { WORKER_METRICS_PORT: String(WORKER_METRICS_PORT) },
    "worker",
  );
  await waitForHttp(`${BASE}/healthz`, 30_000, "api");
  await waitForHttp(`http://127.0.0.1:${RELAY_METRICS_PORT}/metrics`, 20_000, "relay metrics");
  await waitForHttp(`http://127.0.0.1:${WORKER_METRICS_PORT}/metrics`, 20_000, "worker metrics");

  // 4. ingest
  const ingest = await fetch(`${BASE}/v1/events`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${apiKey}`,
      "content-type": "application/json",
      "idempotency-key": `pipe-${randomUUID()}`,
    },
    body: JSON.stringify({ type: "order.paid", payload: { orderId: 42 } }),
  });
  assert.ok(ingest.status === 202 || ingest.status === 200, `ingest status ${ingest.status}`);
  const ingestJson = await ingest.json();
  const eventId = ingestJson.id;

  // 5. delivery succeeds end to end
  const delivered = await (async () => {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      const result = await query(
      `SELECT d.status::text AS status, d.attempt,
              (SELECT COUNT(*) FROM delivery_attempts da WHERE da.delivery_id = d.id)::int AS cnt
         FROM deliveries d WHERE d.event_id = $1`,
        [eventId],
      );
      if (result.rows[0]?.status === "succeeded") return result.rows[0];
      await delay(300);
    }
    return null;
  })();
  assert.ok(delivered, "delivery must succeed end to end");
  assert.equal(delivered.cnt, 1);
  assert.equal(delivered.attempt, 1);

  const attemptRow = (await query(
    `SELECT da.status_code FROM delivery_attempts da
       JOIN deliveries d ON d.id = da.delivery_id
      WHERE d.event_id = $1 ORDER BY da.id DESC LIMIT 1`,
    [eventId],
  )).rows[0];
  assert.equal(attemptRow?.status_code, 200);

  const accepted = readFileSync(logFileFullPath, "utf8").split("\n").filter((line) => line.trim() !== "").map((l) => JSON.parse(l));
  assert.equal(accepted.length, 1, "receiver logs exactly one webhook");
  assert.equal(accepted[0].verified, true, "receiver verifies the HMAC signature");
  assert.equal(accepted[0].eventId, eventId);

  // 6. metrics on all three services
  for (const [port, label, needle] of [
    [API_METRICS_PORT, "api metrics", "relay_events_ingested_total"],
    [RELAY_METRICS_PORT, "relay metrics", "relay_outbox_lag_seconds"],
    [WORKER_METRICS_PORT, "worker metrics", 'relay_delivery_attempts_total{outcome="success"'],
  ]) {
    const text = await (await fetch(`http://127.0.0.1:${port}/metrics`)).text();
    assert.ok(text.includes(needle), `${label} should expose ${needle}`);
  }

  try { rmSync(logFileFullPath, { force: true }); } catch {}
});
