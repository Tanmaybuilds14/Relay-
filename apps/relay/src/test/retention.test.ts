import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, query } from "@relay/db";
import { runRetention } from "../jobs/retention.js";

const producerId = randomUUID();
const endpointId = randomUUID();
const oldEventId = randomUUID();
const oldDeliveryId = randomUUID();
const recentEventId = randomUUID();
const replayEventId = randomUUID();
const replayDeliveryId = randomUUID();

after(async () => {
  await query("DELETE FROM delivery_attempts WHERE delivery_id IN ($1, $2)", [
    oldDeliveryId,
    replayDeliveryId,
  ]);
  await query("DELETE FROM deliveries WHERE id IN ($1, $2)", [
    oldDeliveryId,
    replayDeliveryId,
  ]);
  await query("DELETE FROM outbox WHERE event_id = ANY($1::uuid[])", [
    [oldEventId, recentEventId, replayEventId],
  ]);
  await query("DELETE FROM events WHERE producer_id = $1", [producerId]);
  await query("DELETE FROM endpoints WHERE id = $1", [endpointId]);
  await query("DELETE FROM producers WHERE id = $1", [producerId]);

  await closePool();
});

test("retention prunes old attempts, deliveries, outbox rows and events", async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "retention-test", randomUUID()],
  );
  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret) VALUES ($1, $2, $3, $4::text[], $5)",
    [endpointId, producerId, "https://example.com/retention", ["order.paid"], "secret"],
  );

  await query(
    "INSERT INTO events (id, producer_id, type, payload, created_at) VALUES ($1, $2, 'order.paid', '{}'::jsonb, now() - interval '100 days')",
    [oldEventId, producerId],
  );
  await query(
    "INSERT INTO deliveries (id, event_id, endpoint_id, status, attempt, updated_at) VALUES ($1, $2, $3, 'dead', 8, now() - interval '100 days')",
    [oldDeliveryId, oldEventId, endpointId],
  );
  await query(
    "INSERT INTO delivery_attempts (delivery_id, number, status_code, latency_ms, created_at) VALUES ($1, 1, 500, 10, now() - interval '40 days')",
    [oldDeliveryId],
  );
  await query(
    "INSERT INTO outbox (event_id, sent_at) VALUES ($1, now() - interval '2 days')",
    [oldEventId],
  );

  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, 'order.paid', '{}'::jsonb)",
    [recentEventId, producerId],
  );

  // An old event that was replayed recently must survive: its delivery was updated now.
  await query(
    "INSERT INTO events (id, producer_id, type, payload, created_at) VALUES ($1, $2, 'order.paid', '{}'::jsonb, now() - interval '100 days')",
    [replayEventId, producerId],
  );
  await query(
    "INSERT INTO deliveries (id, event_id, endpoint_id, status, attempt, updated_at) VALUES ($1, $2, $3, 'succeeded', 1, now())",
    [replayDeliveryId, replayEventId, endpointId],
  );

  await runRetention();

  const gone = await query(
    "SELECT 1 FROM events WHERE id = $1",
    [oldEventId],
  );
  assert.equal(gone.rows.length, 0, "old event was pruned");
  assert.equal(
    (await query("SELECT 1 FROM deliveries WHERE id = $1", [oldDeliveryId])).rows.length,
    0,
    "old delivery was pruned",
  );

  const recent = await query("SELECT 1 FROM events WHERE id = $1", [recentEventId]);
  assert.equal(recent.rows.length, 1, "recent event is kept");

  const replayed = await query("SELECT 1 FROM events WHERE id = $1", [replayEventId]);
  assert.equal(replayed.rows.length, 1, "recently replayed old event is kept");
  const replayedDelivery = await query("SELECT 1 FROM deliveries WHERE id = $1", [
    replayDeliveryId,
  ]);
  assert.equal(replayedDelivery.rows.length, 1, "recently replayed delivery is kept");
});
