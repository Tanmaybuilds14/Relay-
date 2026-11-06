import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import { processOutboxBatch } from "../fanout.js";

const producerId = randomUUID();
const subscribedEndpointId = randomUUID();
const inactiveEndpointId = randomUUID();
const otherTypeEndpointId = randomUUID();
const eventId = randomUUID();

let deliveryId: string | null = null;

after(async () => {
  if (deliveryId) {
    await deliveriesQueue.getJob(deliveryId).then((job) => job?.remove()).catch(() => undefined);
  }
  await query("DELETE FROM delivery_attempts WHERE delivery_id IN (SELECT id FROM deliveries WHERE event_id = $1)", [eventId]).catch(() => undefined);
  await query("DELETE FROM deliveries WHERE event_id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM outbox WHERE event_id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM events WHERE id = $1", [eventId]).catch(() => undefined);
  await query("DELETE FROM endpoints WHERE producer_id = $1", [producerId]).catch(() => undefined);
  await query("DELETE FROM producers WHERE id = $1", [producerId]).catch(() => undefined);

  await deliveriesQueue.close().catch(() => undefined);
  await closePool().catch(() => undefined);
});

test("outbox fan-out creates deliveries for active subscribed endpoints and is idempotent", { timeout: 30_000 }, async () => {
  await query("INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)", [
    producerId,
    "relay-fanout-e2e",
    randomUUID(),
  ]);

  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret, active) VALUES ($1, $2, $3, $4, $5, true)",
    [subscribedEndpointId, producerId, "https://example.com/hook", ["order.paid"], "test-secret"],
  );
  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret, active) VALUES ($1, $2, $3, $4, $5, false)",
    [inactiveEndpointId, producerId, "https://example.com/inactive", ["order.paid"], "test-secret"],
  );
  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret, active) VALUES ($1, $2, $3, $4, $5, true)",
    [otherTypeEndpointId, producerId, "https://example.com/refunds", ["order.refunded"], "test-secret"],
  );

  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, $3, $4::jsonb)",
    [eventId, producerId, "order.paid", JSON.stringify({ orderId: 11 })],
  );
  await query("INSERT INTO outbox (event_id) VALUES ($1)", [eventId]);

  const first = await processOutboxBatch(50, { eventIds: [eventId] });
  assert.equal(first.outboxRows, 1);
  assert.equal(first.deliveriesCreated, 1);
  assert.equal(first.jobsEnqueued, 1);

  const deliveries = await query<{ id: string; endpoint_id: string; status: string; attempt: number }>(
    "SELECT id, endpoint_id, status::text AS status, attempt FROM deliveries WHERE event_id = $1",
    [eventId],
  );
  assert.equal(deliveries.rows.length, 1);
  assert.equal(deliveries.rows[0].endpoint_id, subscribedEndpointId);
  assert.equal(deliveries.rows[0].status, "pending");
  assert.equal(deliveries.rows[0].attempt, 0);
  deliveryId = deliveries.rows[0].id;

  const job = await deliveriesQueue.getJob(deliveryId);
  assert.ok(job, "fan-out should enqueue a delivery job keyed by delivery id");

  const outbox = await query<{ sent_at: Date | null }>(
    "SELECT sent_at FROM outbox WHERE event_id = $1",
    [eventId],
  );
  assert.ok(outbox.rows[0]?.sent_at, "outbox row should be marked sent");

  const alreadySent = await processOutboxBatch(50, { eventIds: [eventId] });
  assert.equal(alreadySent.outboxRows, 0);

  // Simulate a crash between enqueue and marking the row sent: the retry must not
  // duplicate the delivery, and the duplicate job id must be ignored by BullMQ.
  await query("UPDATE outbox SET sent_at = NULL WHERE event_id = $1", [eventId]);
  const retried = await processOutboxBatch(50, { eventIds: [eventId] });
  assert.equal(retried.outboxRows, 1);
  assert.equal(retried.deliveriesCreated, 0);
  assert.equal(retried.jobsEnqueued, 1);

  const count = await query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM deliveries WHERE event_id = $1",
    [eventId],
  );
  assert.equal(count.rows[0].count, 1);
});
