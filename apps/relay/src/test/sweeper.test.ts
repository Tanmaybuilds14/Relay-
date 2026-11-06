import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import { sweepPendingDeliveries } from "../jobs/sweeper.js";

const producerId = randomUUID();
const endpointId = randomUUID();
const eventId = randomUUID();
const deliveryId = randomUUID();

after(async () => {
  const job = await deliveriesQueue.getJob(`${deliveryId}-sweep`);
  await job?.remove().catch(() => undefined);

  await query("DELETE FROM delivery_attempts WHERE delivery_id = $1", [deliveryId]);
  await query("DELETE FROM deliveries WHERE id = $1", [deliveryId]);
  await query("DELETE FROM outbox WHERE event_id = $1", [eventId]);
  await query("DELETE FROM events WHERE id = $1", [eventId]);
  await query("DELETE FROM endpoints WHERE id = $1", [endpointId]);
  await query("DELETE FROM producers WHERE id = $1", [producerId]);

  await deliveriesQueue.close();
  await closePool();
});

test("re-enqueues a stale pending delivery under a colon-free job id", async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "sweeper-test", randomUUID()],
  );
  await query(
    "INSERT INTO endpoints (id, producer_id, url, event_types, secret) VALUES ($1, $2, $3, $4::text[], $5)",
    [endpointId, producerId, "https://example.com/sweep", ["order.paid"], "secret"],
  );
  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, 'order.paid', '{}'::jsonb)",
    [eventId, producerId],
  );
  await query(
    "INSERT INTO deliveries (id, event_id, endpoint_id, status, attempt) VALUES ($1, $2, $3, 'pending', 0)",
    [deliveryId, eventId, endpointId],
  );
  await query(
    "UPDATE deliveries SET updated_at = now() - interval '1 hour' WHERE id = $1",
    [deliveryId],
  );

  const swept = await sweepPendingDeliveries(900);
  assert.ok(swept >= 1, "the stale pending delivery is swept");

  const job = await deliveriesQueue.getJob(`${deliveryId}-sweep`);
  assert.ok(job, "a sweep job exists for the delivery");
  assert.equal(job.data.deliveryId, deliveryId);

  const fresh = await sweepPendingDeliveries(900);
  assert.ok(fresh >= 0, "repeated sweeps do not throw");
});
