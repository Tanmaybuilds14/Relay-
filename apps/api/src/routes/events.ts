import { Router } from "express";
import { z } from "zod";
import { withTransaction } from "@relay/db";
import { eventIngested } from "@relay/observability";
import { HttpError, badRequest, formatIssues } from "../httpErrors.js";
import { getProducer } from "../middleware/apiKey.js";

const ingestSchema = z.object({
  type: z.string().min(1).max(255),
  payload: z.record(z.string(), z.unknown()),
});

const IDEMPOTENCY_KEY_MAX = 200;

interface IngestResult {
  id: string;
  replay: boolean;
}

function ingestEvent(
  producerId: string,
  type: string,
  payload: Record<string, unknown>,
  idempotencyKey: string | undefined,
): Promise<IngestResult> {
  return withTransaction(async (client) => {
    if (idempotencyKey) {
      const inserted = await client.query<{ id: string; created_at: Date }>(
        "INSERT INTO events (producer_id, type, payload, idempotency_key) VALUES ($1, $2, $3, $4) ON CONFLICT (producer_id, idempotency_key) DO NOTHING RETURNING id, created_at",
        [producerId, type, payload, idempotencyKey],
      );

      if (inserted.rows.length === 0) {
        const existing = await client.query<{ id: string }>(
          "SELECT id FROM events WHERE producer_id = $1 AND idempotency_key = $2",
          [producerId, idempotencyKey],
        );
        if (existing.rows.length === 0) {
          throw new HttpError(500, "idempotency race lost the event");
        }
        return { id: existing.rows[0].id, replay: true };
      }

      const id = inserted.rows[0].id;
      await client.query("INSERT INTO outbox (event_id) VALUES ($1)", [id]);
      return { id, replay: false };
    }

    const inserted = await client.query<{ id: string }>(
      "INSERT INTO events (producer_id, type, payload) VALUES ($1, $2, $3) RETURNING id",
      [producerId, type, payload],
    );
    const id = inserted.rows[0].id;
    await client.query("INSERT INTO outbox (event_id) VALUES ($1)", [id]);
    return { id, replay: false };
  });
}

export const eventsRouter: Router = Router();

eventsRouter.post(
  "/events",
  async (req, res) => {
    const producer = getProducer(req);

    const parsed = ingestSchema.safeParse(req.body);
    if (!parsed.success) {
      throw badRequest("invalid event", formatIssues(parsed.error));
    }

    let idempotencyKey: string | undefined;
    const rawKey = req.headers["idempotency-key"];
    if (typeof rawKey === "string") {
      const key = rawKey.trim();
      if (key.length > 0) {
        if (key.length > IDEMPOTENCY_KEY_MAX) {
          throw badRequest("idempotency key too long");
        }
        idempotencyKey = key;
      }
    }

    const result = await ingestEvent(
      producer.id,
      parsed.data.type,
      parsed.data.payload,
      idempotencyKey,
    );
    eventIngested.inc({ type: parsed.data.type });

    res.status(result.replay ? 200 : 202).json({
      id: result.id,
    });
  },
);
