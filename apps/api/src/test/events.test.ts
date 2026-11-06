import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { query, closePool } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import { createApp } from "../app.js";
import { generateApiKey, hashApiKey } from "../lib/apiKeys.js";

interface ProducerHandle {
  id: string;
  token: string;
}

async function createTestProducer(name: string): Promise<ProducerHandle> {
  const token = generateApiKey();
  const rows = await query<{ id: string }>(
    "INSERT INTO producers (name, api_key_hash) VALUES ($1, $2) RETURNING id",
    [name, hashApiKey(token)],
  );
  return { id: rows.rows[0].id, token };
}

async function deleteTestProducer(id: string): Promise<void> {
  await query("DELETE FROM outbox WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1)", [
    id,
  ]);
  await query("DELETE FROM events WHERE producer_id = $1", [id]);
  await query("DELETE FROM producers WHERE id = $1", [id]);
}

interface StartedApp {
  port: number;
  stop: () => Promise<void>;
}

async function startApp(): Promise<StartedApp> {
  const handle = createApp();
  const server = http.createServer(handle.app);
  server.listen(0);
  await once(server, "listening");
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          handle.close();
          resolve();
        });
      }),
  };
}

async function postEvent(
  port: number,
  token: string,
  body: unknown,
  extras: Record<string, string> = {},
): Promise<{ status: number; json: unknown }> {
  const response = await fetch(`http://127.0.0.1:${port}/v1/events`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...extras,
    },
    body: JSON.stringify(body),
  });
  const json: unknown = await response.json().catch(() => null);
  return { status: response.status, json };
}

test("same Idempotency-Key twice returns the same event id with one row", async () => {
  const app = await startApp();
  const producer = await createTestProducer(`api-test-${randomUUID()}`);

  try {
    const key = `it-${randomUUID()}`;
    const body = { type: "test.type", payload: { order: 42 } };

    const first = await postEvent(app.port, producer.token, body, {
      "idempotency-key": key,
    });
    assert.equal(first.status, 202);
    assert.equal(
      typeof (first.json as { id: string }).id,
      "string",
      "first ingest returns an id",
    );

    const second = await postEvent(app.port, producer.token, body, {
      "idempotency-key": key,
    });
    assert.equal(second.status, 200);
    assert.equal(
      (second.json as { id: string }).id,
      (first.json as { id: string }).id,
      "replayed ingest returns the original id",
    );

    const rows = await query<{ c: string }>(
      "SELECT count(*)::text AS c FROM events WHERE producer_id = $1 AND idempotency_key = $2",
      [producer.id, key],
    );
    assert.equal(rows.rows[0].c, "1", "exactly one event row");
  } finally {
    await app.stop();
    await deleteTestProducer(producer.id);
  }
});

test("ingest without Idempotency-Key always creates a new event", async () => {
  const app = await startApp();
  const producer = await createTestProducer(`api-test-${randomUUID()}`);

  try {
    const body = { type: "test.type", payload: { order: 43 } };
    const first = await postEvent(app.port, producer.token, body);
    assert.equal(first.status, 202);
    const second = await postEvent(app.port, producer.token, body);
    assert.equal(second.status, 202);
    assert.notEqual(
      (second.json as { id: string }).id,
      (first.json as { id: string }).id,
    );
  } finally {
    await app.stop();
    await deleteTestProducer(producer.id);
  }
});

test("rejects invalid API keys, oversized bodies, and non-object payloads", async () => {
  const app = await startApp();
  const producer = await createTestProducer(`api-test-${randomUUID()}`);

  try {
    const unauthorized = await fetch(`http://127.0.0.1:${app.port}/v1/events`, {
      method: "POST",
      headers: {
        authorization: "Bearer rk_live_totally-invalid-key-value-123456789",
        "content-type": "application/json",
      },
      body: JSON.stringify({ type: "test.type", payload: {} }),
    });
    assert.equal(unauthorized.status, 401);

    const oversized = await fetch(`http://127.0.0.1:${app.port}/v1/events`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${producer.token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        type: "test.type",
        payload: { blob: "x".repeat(300_000) },
      }),
    });
    assert.equal(oversized.status, 413);

    const badPayload = await postEvent(app.port, producer.token, {
      type: "test.type",
      payload: [1, 2, 3],
    });
    assert.equal(badPayload.status, 400);

    const missingType = await postEvent(app.port, producer.token, {
      payload: {},
    });
    assert.equal(missingType.status, 400);
  } finally {
    await app.stop();
    await deleteTestProducer(producer.id);
  }
});

after(async () => {
  await deliveriesQueue.close();
  await closePool();
});
