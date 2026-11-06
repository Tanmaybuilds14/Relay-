import { Router } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { query, withTransaction } from "@relay/db";
import { deliveriesQueue, type DeliveryJobData } from "@relay/queue";
import {
  HttpError,
  conflict,
  formatIssues,
  notFound,
} from "../httpErrors.js";
import { getProducer } from "../middleware/apiKey.js";

const listSchema = z.object({
  status: z.enum(["pending", "succeeded", "dead"]).optional(),
  endpointId: z.string().uuid().optional(),
  eventId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

interface DeliveryListItem {
  id: string;
  event_id: string;
  endpoint_id: string;
  status: string;
  attempt: number;
  updated_at: Date;
  event_type: string;
  endpoint_url: string;
}

interface DeliveryDetailItem extends DeliveryListItem {
  payload: unknown;
  event_created_at: Date;
}

interface AttemptItem {
  number: number;
  status_code: number | null;
  latency_ms: number;
  error: string | null;
  created_at: Date;
}

function serializeDeliveryListItem(row: DeliveryListItem) {
  return {
    id: row.id,
    eventId: row.event_id,
    endpointId: row.endpoint_id,
    endpointUrl: row.endpoint_url,
    eventType: row.event_type,
    status: row.status,
    attempt: row.attempt,
    updatedAt: row.updated_at.toISOString(),
  };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

// BullMQ rejects ":" in custom job ids unless it splits into exactly three parts,
// so replay ids stay colon-free.
function replaySuffix(): string {
  return `${Date.now()}-${randomBytes(4).toString("hex")}`;
}

export const deliveriesRouter: Router = Router();

deliveriesRouter.get("/deliveries", async (req, res) => {
  const producer = getProducer(req);

  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new HttpError(400, "invalid query", formatIssues(parsed.error).join("; "));
  }

  const where: string[] = ["ev.producer_id = $1"];
  const values: unknown[] = [producer.id];

  if (parsed.data.endpointId && isUuid(parsed.data.endpointId)) {
    values.push(parsed.data.endpointId);
    where.push(`d.endpoint_id = $${values.length}`);
  }
  if (parsed.data.eventId && isUuid(parsed.data.eventId)) {
    values.push(parsed.data.eventId);
    where.push(`d.event_id = $${values.length}`);
  }
  if (parsed.data.status) {
    values.push(parsed.data.status);
    where.push(`d.status::text = $${values.length}`);
  }
  values.push(parsed.data.limit ?? 20);

  const rows = await query<DeliveryListItem>(
    `SELECT d.id, d.event_id, d.endpoint_id, d.status::text AS status, d.attempt, d.updated_at, ev.type AS event_type, ep.url AS endpoint_url
      FROM deliveries d
      JOIN events ev ON ev.id = d.event_id
      JOIN endpoints ep ON ep.id = d.endpoint_id
      WHERE ${where.join(" AND ")}
      ORDER BY d.updated_at DESC
      LIMIT $${values.length}`,
    values,
  );
  res.json({ deliveries: rows.rows.map(serializeDeliveryListItem) });
});

deliveriesRouter.get("/deliveries/:id", async (req, res) => {
  const producer = getProducer(req);

  if (!isUuid(req.params.id)) {
    throw notFound("delivery not found");
  }

  const deliveryRows = await query<DeliveryDetailItem>(
    `SELECT d.id, d.event_id, d.endpoint_id, d.status::text AS status, d.attempt, d.updated_at, ev.created_at AS event_created_at, ev.type AS event_type, ev.payload, ep.url AS endpoint_url
      FROM deliveries d
      JOIN events ev ON ev.id = d.event_id
      JOIN endpoints ep ON ep.id = d.endpoint_id
      WHERE d.id = $1 AND ev.producer_id = $2`,
    [req.params.id, producer.id],
  );
  if (deliveryRows.rows.length === 0) {
    throw notFound("delivery not found");
  }
  const row = deliveryRows.rows[0];

  const attempts = await query<AttemptItem>(
    "SELECT number, status_code, latency_ms, error, created_at FROM delivery_attempts WHERE delivery_id = $1 ORDER BY number DESC LIMIT 50",
    [req.params.id],
  );

  res.json({
    delivery: serializeDeliveryListItem(row),
    event: {
      id: row.event_id,
      type: row.event_type,
      payload: row.payload,
      createdAt: row.event_created_at.toISOString(),
    },
    attempts: attempts.rows.map((attempt) => ({
      number: attempt.number,
      statusCode: attempt.status_code,
      latencyMs: attempt.latency_ms,
      error: attempt.error,
      createdAt: attempt.created_at.toISOString(),
    })),
  });
});

deliveriesRouter.post("/deliveries/:id/replay", async (req, res) => {
  const producer = getProducer(req);

  if (!isUuid(req.params.id)) {
    throw notFound("delivery not found");
  }

  const id = await withTransaction(async (client) => {
    const locked = await client.query<{ id: string; status: string }>(
      "SELECT d.id, d.status::text AS status FROM deliveries d JOIN events ev ON ev.id = d.event_id WHERE d.id = $1 AND ev.producer_id = $2 FOR UPDATE",
      [req.params.id, producer.id],
    );
    const existing = locked.rows[0];
    if (!existing) {
      throw notFound("delivery not found");
    }
    if (existing.status !== "dead") {
      throw conflict("delivery is not dead");
    }

    const updated = await client.query<{ id: string }>(
      "UPDATE deliveries SET status = 'pending', attempt = 0, updated_at = now() WHERE id = $1 RETURNING id",
      [req.params.id],
    );
    return updated.rows[0].id;
  });

  await deliveriesQueue.add(
    "deliver",
    { deliveryId: id, v: 1 } satisfies DeliveryJobData,
    { jobId: `${id}-replay-${replaySuffix()}` },
  );

  res.status(202).json({ id, status: "pending" });
});
