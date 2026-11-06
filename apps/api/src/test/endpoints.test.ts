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

interface EndpointBody {
  endpoint: {
    id: string;
    url: string;
    eventTypes: string[];
    active: boolean;
    apiVersion: string;
  };
  secret?: string;
}

async function setup(): Promise<{ producer: TestProducer; other: TestProducer }> {
  app ??= await startApp();
  const producer = await createTestProducer();
  const other = await createTestProducer();
  producerIds.push(producer.id, other.id);
  return { producer, other };
}

test("endpoints reject missing API keys", async () => {
  const { producer } = await setup();
  const response = await request(app!.port, null, "/endpoints");
  assert.equal(response.status, 401);
  assert.equal((await request(app!.port, producer.token, "/endpoints")).status, 200);
});

test("creates, lists, updates and rotates an endpoint", async () => {
  const { producer } = await setup();

  const created = await request(app!.port, producer.token, "/endpoints", {
    method: "POST",
    body: JSON.stringify({
      url: "http://127.0.0.1:4000/webhook",
      eventTypes: ["order.paid", "order.refunded"],
    }),
  });
  assert.equal(created.status, 201);
  const body = created.json as EndpointBody;
  assert.match(body.secret ?? "", /^whsec_/);
  assert.deepEqual(body.endpoint.eventTypes, ["order.paid", "order.refunded"]);
  assert.equal(body.endpoint.active, true);

  const listed = await request(app!.port, producer.token, "/endpoints");
  assert.equal(listed.status, 200);
  const endpoints = (listed.json as { endpoints: { id: string }[] }).endpoints;
  assert.ok(endpoints.some((endpoint) => endpoint.id === body.endpoint.id));

  const patched = await request(
    app!.port,
    producer.token,
    `/endpoints/${body.endpoint.id}`,
    { method: "PATCH", body: JSON.stringify({ active: false }) },
  );
  assert.equal(patched.status, 200);
  assert.equal((patched.json as EndpointBody).endpoint.active, false);

  const rotated = await request(
    app!.port,
    producer.token,
    `/endpoints/${body.endpoint.id}/rotate-secret`,
    { method: "POST" },
  );
  assert.equal(rotated.status, 200);
  const newSecret = (rotated.json as { secret: string }).secret;
  assert.match(newSecret, /^whsec_/);
  assert.notEqual(newSecret, body.secret);

  const stored = await query<{
    previous_secret: string | null;
    previous_secret_set_at: Date | null;
  }>(
    "SELECT previous_secret, previous_secret_set_at FROM endpoints WHERE id = $1",
    [body.endpoint.id],
  );
  assert.ok(stored.rows[0]?.previous_secret, "old secret is kept for the rotation window");
  assert.ok(stored.rows[0]?.previous_secret_set_at, "rotation timestamp is recorded");
});

test("validates endpoint input and rejects unsafe URLs", async () => {
  const { producer } = await setup();

  const noTypes = await request(app!.port, producer.token, "/endpoints", {
    method: "POST",
    body: JSON.stringify({ url: "https://example.com/hook", eventTypes: [] }),
  });
  assert.equal(noTypes.status, 400);

  const credentials = await request(app!.port, producer.token, "/endpoints", {
    method: "POST",
    body: JSON.stringify({
      url: "https://user:password@example.com/hook",
      eventTypes: ["order.paid"],
    }),
  });
  assert.equal(credentials.status, 400);

  const emptyPatch = await request(app!.port, producer.token, "/endpoints", {
    method: "POST",
    body: JSON.stringify({
      url: "https://example.com/hook",
      eventTypes: ["order.paid"],
    }),
  });
  assert.equal(emptyPatch.status, 201);
  const id = (emptyPatch.json as EndpointBody).endpoint.id;

  const nothing = await request(
    app!.port,
    producer.token,
    `/endpoints/${id}`,
    { method: "PATCH", body: JSON.stringify({}) },
  );
  assert.equal(nothing.status, 400);
});

test("scopes endpoint access to the authenticated producer", async () => {
  const { producer, other } = await setup();

  const created = await request(app!.port, producer.token, "/endpoints", {
    method: "POST",
    body: JSON.stringify({
      url: "http://127.0.0.1:4000/scoped",
      eventTypes: ["order.paid"],
    }),
  });
  assert.equal(created.status, 201);
  const id = (created.json as EndpointBody).endpoint.id;

  assert.equal((await request(app!.port, other.token, `/endpoints/${id}`)).status, 404);
  assert.equal(
    (
      await request(app!.port, other.token, `/endpoints/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: false }),
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(app!.port, other.token, `/endpoints/${id}/rotate-secret`, {
        method: "POST",
      })
    ).status,
    404,
  );
});

test("replay-dead requeues only dead deliveries for that endpoint", async () => {
  const { producer } = await setup();

  const created = await request(app!.port, producer.token, "/endpoints", {
    method: "POST",
    body: JSON.stringify({
      url: "http://127.0.0.1:4000/replay-dead",
      eventTypes: ["order.paid"],
    }),
  });
  const endpointId = (created.json as EndpointBody).endpoint.id;

  const empty = await request(
    app!.port,
    producer.token,
    `/endpoints/${endpointId}/replay-dead`,
    { method: "POST" },
  );
  assert.equal(empty.status, 202);
  assert.equal((empty.json as { replayed: number }).replayed, 0);

  const eventId = randomUUID();
  const deliveryId = randomUUID();
  await query(
    "INSERT INTO events (id, producer_id, type, payload) VALUES ($1, $2, 'order.paid', '{}'::jsonb)",
    [eventId, producer.id],
  );
  await query(
    "INSERT INTO deliveries (id, event_id, endpoint_id, status, attempt) VALUES ($1, $2, $3, 'dead', 8)",
    [deliveryId, eventId, endpointId],
  );

  const replayed = await request(
    app!.port,
    producer.token,
    `/endpoints/${endpointId}/replay-dead`,
    { method: "POST" },
  );
  assert.equal(replayed.status, 202);
  assert.equal((replayed.json as { replayed: number }).replayed, 1);

  const row = await query<{ status: string; attempt: number }>(
    "SELECT status::text AS status, attempt FROM deliveries WHERE id = $1",
    [deliveryId],
  );
  assert.equal(row.rows[0].status, "pending");
  assert.equal(row.rows[0].attempt, 0);

  const jobs = await deliveriesQueue.getJobs(["waiting", "delayed", "active"]);
  for (const job of jobs) {
    if (job?.data?.deliveryId === deliveryId) {
      await job.remove().catch(() => undefined);
    }
  }
});
