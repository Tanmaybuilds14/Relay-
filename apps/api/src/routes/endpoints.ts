import { Router } from "express";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { query } from "@relay/db";
import {
  SsrfError,
  assertSafeTarget,
  encryptSecret,
  generateEndpointSecret,
} from "@relay/security";
import { deliveriesQueue, type DeliveryJobData } from "@relay/queue";
import { badRequest, formatIssues, notFound } from "../httpErrors.js";
import { getProducer } from "../middleware/apiKey.js";

const createSchema = z.object({
  url: z.string().min(1).max(2048),
  eventTypes: z
    .array(z.string().min(1).max(200))
    .min(1)
    .max(100),
});

const patchSchema = z.object({
  url: z.string().min(1).max(2048).optional(),
  eventTypes: z
    .array(z.string().min(1).max(200))
    .min(1)
    .max(100)
    .optional(),
  active: z.boolean().optional(),
});

interface EndpointRow {
  id: string;
  url: string;
  event_types: string[];
  active: boolean;
  api_version: string;
  created_at: Date;
}

function serializeEndpoint(row: EndpointRow) {
  return {
    id: row.id,
    url: row.url,
    eventTypes: row.event_types,
    active: row.active,
    apiVersion: row.api_version,
    createdAt: row.created_at.toISOString(),
  };
}

async function checkUrl(url: string): Promise<void> {
  try {
    await assertSafeTarget(url);
  } catch (error) {
    if (error instanceof SsrfError) {
      throw badRequest(`endpoint url rejected: ${error.message}`);
    }
    throw error;
  }
}

// A malformed id would reach Postgres as a uuid parameter and fail with 22P02,
// which surfaces as a 500. Treat it as a missing endpoint, like the delivery routes do.
function requireUuid(id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw notFound("endpoint not found");
  }
  return id;
}

async function loadScopedEndpoint(
  id: string,
  producerId: string,
): Promise<EndpointRow> {
  const rows = await query<EndpointRow>(
    "SELECT id, url, event_types, active, api_version, created_at FROM endpoints WHERE id = $1 AND producer_id = $2",
    [id, producerId],
  );
  if (rows.rows.length === 0) {
    throw notFound("endpoint not found");
  }
  return rows.rows[0];
}

export const endpointsRouter: Router = Router();

endpointsRouter.get("/endpoints", async (req, res) => {
  const producer = getProducer(req);
  const rows = await query<EndpointRow>(
    "SELECT id, url, event_types, active, api_version, created_at FROM endpoints WHERE producer_id = $1 ORDER BY created_at DESC",
    [producer.id],
  );
  res.json({ endpoints: rows.rows.map(serializeEndpoint) });
});

endpointsRouter.post("/endpoints", async (req, res) => {
  const producer = getProducer(req);

  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) {
    throw badRequest("invalid endpoint", formatIssues(parsed.error));
  }

  await checkUrl(parsed.data.url);

  const plaintext = generateEndpointSecret();
  const stored = encryptSecret(plaintext);

  const inserted = await query<EndpointRow>(
    "INSERT INTO endpoints (producer_id, url, event_types, secret) VALUES ($1, $2, $3::text[], $4) RETURNING id, url, event_types, active, api_version, created_at",
    [producer.id, parsed.data.url, parsed.data.eventTypes, stored],
  );

  res.status(201).json({
    endpoint: serializeEndpoint(inserted.rows[0]),
    secret: plaintext,
  });
});

endpointsRouter.get("/endpoints/:id", async (req, res) => {
  const producer = getProducer(req);
  const row = await loadScopedEndpoint(requireUuid(req.params.id), producer.id);
  res.json({ endpoint: serializeEndpoint(row) });
});

endpointsRouter.patch("/endpoints/:id", async (req, res) => {
  const producer = getProducer(req);
  const id = requireUuid(req.params.id);

  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) {
    throw badRequest("invalid patch", formatIssues(parsed.error));
  }
  if (
    parsed.data.active === undefined &&
    parsed.data.eventTypes === undefined &&
    parsed.data.url === undefined
  ) {
    throw badRequest("nothing to update");
  }

  if (parsed.data.url !== undefined) {
    await checkUrl(parsed.data.url);
  }

  const fields: string[] = [];
  const params: unknown[] = [];
  if (parsed.data.url !== undefined) {
    params.push(parsed.data.url);
    fields.push(`url = $${3 + params.length - 1}`);
  }
  if (parsed.data.eventTypes !== undefined) {
    params.push(parsed.data.eventTypes);
    fields.push(`event_types = $${3 + params.length - 1}::text[]`);
  }
  if (parsed.data.active !== undefined) {
    params.push(parsed.data.active);
    fields.push(`active = $${3 + params.length - 1}`);
  }

  const updated = await query<EndpointRow>(
    `UPDATE endpoints SET ${fields.join(", ")} WHERE id = $1 AND producer_id = $2 RETURNING id, url, event_types, active, api_version, created_at`,
    [id, producer.id, ...params],
  );
  if (updated.rows.length === 0) {
    throw notFound("endpoint not found");
  }
  res.json({ endpoint: serializeEndpoint(updated.rows[0]) });
});

endpointsRouter.post("/endpoints/:id/rotate-secret", async (req, res) => {
  const producer = getProducer(req);
  const id = requireUuid(req.params.id);

  const plaintext = generateEndpointSecret();
  const stored = encryptSecret(plaintext);

  const updated = await query<{ id: string }>(
    "UPDATE endpoints SET secret = $3, previous_secret = secret, previous_secret_set_at = now() WHERE id = $1 AND producer_id = $2 RETURNING id",
    [id, producer.id, stored],
  );
  if (updated.rows.length === 0) {
    throw notFound("endpoint not found");
  }

  res.json({ id: updated.rows[0].id, secret: plaintext });
});

endpointsRouter.post("/endpoints/:id/replay-dead", async (req, res) => {
  const producer = getProducer(req);
  const id = requireUuid(req.params.id);

  const endpoints = await query<{ id: string }>(
    "SELECT id FROM endpoints WHERE id = $1 AND producer_id = $2",
    [id, producer.id],
  );
  if (endpoints.rows.length === 0) {
    throw notFound("endpoint not found");
  }

  const reset = await query<{ id: string }>(
    "UPDATE deliveries SET status = 'pending', attempt = 0, updated_at = now() WHERE endpoint_id = $1 AND status = 'dead' RETURNING id",
    [endpoints.rows[0].id],
  );

  if (reset.rows.length > 0) {
    await deliveriesQueue.addBulk(
      reset.rows.map((row) => ({
        name: "deliver",
        data: { deliveryId: row.id, v: 1 } satisfies DeliveryJobData,
        opts: { jobId: `${row.id}-replay-${replaySuffix()}` },
      })),
    );
  }

  res.status(202).json({ replayed: reset.rows.length });
});

// BullMQ rejects ":" in custom job ids unless it splits into exactly three parts,
// so replay ids stay colon-free.
function replaySuffix(): string {
  return `${Date.now()}-${randomBytes(4).toString("hex")}`;
}
