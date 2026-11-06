import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import {
  createTestProducer,
  deleteTestProducer,
  request,
  startApp,
  type StartedApp,
  type TestProducer,
} from "./helpers.js";

let app: StartedApp | null = null;
const producerIds: string[] = [];
const deliveryIds: string[] = [];

after(async () => {
  for (const id of producerIds) {
    await deleteTestProducer(id).catch(() => undefined);
  }
  if (app) {
    await app.stop();
  }
  await deliveriesQueue.close();
  await closePool();
});

interface Seed {
  producer: TestProducer;
  endpointId: string;
  eventId: string;
  deliveryId: string;
}

async function seedDelivery(options: {
  status: "pending" | "succeeded" | "dead";
  attempts: number;
  attemptStatus?: number;
}): Promise<Seed> {
  app ??= await startApp();
  const producer = await createTestProducer();
  producerIds.push(producer.id);

  const endpoint = await query<{ id: string }>(
    "INSERT INTO endpoints (producer_id, url, event_types, secret) VALUES ($1, $2, $3::text[], $4) RETURNING id",
    [producer.id, "https://example.com/hook", ["order.paid"], "encrypted-placeholder"],
  );
  const event = await query<{ id: string }>(
    "INSERT INTO events (producer_id, type, payload) VALUES ($1, 'order.paid', $2::jsonb) RETURNING id",
    [producer.id, JSON.stringify({ orderId: 99, currency: "USD" })],
  );
  const delivery = await query<{ id: string }>(
    "INSERT INTO deliveries (event_id, endpoint_id, status, attempt) VALUES ($1, $2, $3, $4) RETURNING id",
    [event.rows[0].id, endpoint.rows[0].id, options.status, options.attempts],
  );
  deliveryIds.push(delivery.rows[0].id);

  for (let number = 1; number <= options.attempts; number += 1) {
    await query(
      "INSERT INTO delivery_attempts (delivery_id, number, status_code, latency_ms, error) VALUES ($1, $2, $3, $4, $5)",
      [
        delivery.rows[0].id,
        number,
        options.attemptStatus ?? 500,
        number * 10,
        options.attemptStatus && options.attemptStatus < 400 ? null : "endpoint returned an error",
      ],
    );
  }

  return {
    producer,
    endpointId: endpoint.rows[0].id,
    eventId: event.rows[0].id,
    deliveryId: delivery.rows[0].id,
  };
}

async function removeJobsFor(deliveryId: string): Promise<void> {
  const jobs = await deliveriesQueue.getJobs([
    "waiting",
    "delayed",
    "active",
    "completed",
    "failed",
  ]);
  for (const job of jobs) {
    if (job?.data?.deliveryId === deliveryId) {
      await job.remove().catch(() => undefined);
    }
  }
}

test("lists deliveries with status and endpoint filters", async () => {
  const seed = await seedDelivery({ status: "dead", attempts: 8 });

  const dead = await request(app!.port, seed.producer.token, "/deliveries?status=dead");
  assert.equal(dead.status, 200);
  const deadIds = (dead.json as { deliveries: { id: string }[] }).deliveries.map((d) => d.id);
  assert.ok(deadIds.includes(seed.deliveryId));

  const byEndpoint = await request(
    app!.port,
    seed.producer.token,
    `/deliveries?endpointId=${seed.endpointId}`,
  );
  assert.equal(byEndpoint.status, 200);
  assert.equal((byEndpoint.json as { deliveries: unknown[] }).deliveries.length, 1);

  const invalid = await request(app!.port, seed.producer.token, "/deliveries?limit=500");
  assert.equal(invalid.status, 400);
});

test("returns delivery detail with newest attempts first", async () => {
  const seed = await seedDelivery({ status: "dead", attempts: 3, attemptStatus: 503 });

  const detail = await request(
    app!.port,
    seed.producer.token,
    `/deliveries/${seed.deliveryId}`,
  );
  assert.equal(detail.status, 200);

  const body = detail.json as {
    delivery: { id: string; status: string; attempt: number };
    event: { id: string; payload: { orderId: number } };
    attempts: { number: number; statusCode: number | null }[];
  };
  assert.equal(body.delivery.id, seed.deliveryId);
  assert.equal(body.delivery.status, "dead");
  assert.equal(body.event.payload.orderId, 99);
  assert.deepEqual(body.attempts.map((attempt) => attempt.number), [3, 2, 1]);
  assert.equal(body.attempts[0].statusCode, 503);
});

test("does not expose another producer's delivery", async () => {
  const seed = await seedDelivery({ status: "dead", attempts: 1 });
  const other = await createTestProducer();
  producerIds.push(other.id);

  const detail = await request(
    app!.port,
    other.token,
    `/deliveries/${seed.deliveryId}`,
  );
  assert.equal(detail.status, 404);

  const replay = await request(
    app!.port,
    other.token,
    `/deliveries/${seed.deliveryId}/replay`,
    { method: "POST" },
  );
  assert.equal(replay.status, 404);
});

test("replays a dead delivery into a fresh pending sequence", async () => {
  const seed = await seedDelivery({ status: "dead", attempts: 2 });

  const replay = await request(
    app!.port,
    seed.producer.token,
    `/deliveries/${seed.deliveryId}/replay`,
    { method: "POST" },
  );
  assert.equal(replay.status, 202);
  assert.equal((replay.json as { status: string }).status, "pending");

  const row = await query<{ status: string; attempt: number }>(
    "SELECT status::text AS status, attempt FROM deliveries WHERE id = $1",
    [seed.deliveryId],
  );
  assert.equal(row.rows[0].status, "pending");
  assert.equal(row.rows[0].attempt, 0);

  const jobs = await deliveriesQueue.getJobs(["waiting", "delayed", "active", "completed"]);
  const job = jobs.find((candidate) => candidate?.data?.deliveryId === seed.deliveryId);
  assert.ok(job, "replay must enqueue a BullMQ job");
  assert.match(String(job.id), /-replay-\d+-[0-9a-f]{8}$/);
  await job.remove().catch(() => undefined);

  const second = await request(
    app!.port,
    seed.producer.token,
    `/deliveries/${seed.deliveryId}/replay`,
    { method: "POST" },
  );
  assert.equal(second.status, 409);
});

test("rejects replay for non-dead deliveries and unknown ids", async () => {
  const seed = await seedDelivery({ status: "succeeded", attempts: 1, attemptStatus: 200 });

  const conflict = await request(
    app!.port,
    seed.producer.token,
    `/deliveries/${seed.deliveryId}/replay`,
    { method: "POST" },
  );
  assert.equal(conflict.status, 409);

  const missing = await request(
    app!.port,
    seed.producer.token,
    `/deliveries/${randomUUID()}/replay`,
    { method: "POST" },
  );
  assert.equal(missing.status, 404);

  const invalid = await request(
    app!.port,
    seed.producer.token,
    "/deliveries/not-a-uuid",
  );
  assert.equal(invalid.status, 404);
});

test("attempt numbers stay monotonic across a replay", async () => {
  const seed = await seedDelivery({ status: "dead", attempts: 2 });
  await removeJobsFor(seed.deliveryId);

  const replay = await request(
    app!.port,
    seed.producer.token,
    `/deliveries/${seed.deliveryId}/replay`,
    { method: "POST" },
  );
  assert.equal(replay.status, 202);
  await removeJobsFor(seed.deliveryId);

  const next = await query<{ next: number }>(
    "SELECT COALESCE(MAX(number), 0) + 1 AS next FROM delivery_attempts WHERE delivery_id = $1",
    [seed.deliveryId],
  );
  assert.equal(next.rows[0].next, 3);
});
