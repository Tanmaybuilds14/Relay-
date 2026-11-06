import { query, withTransaction } from "@relay/db";
import { deliveriesQueue, type DeliveryJobData } from "@relay/queue";
import { createLogger } from "@relay/observability";

const logger = createLogger("relay.fanout");

interface ClaimedOutboxRow {
  outbox_id: string;
  event_id: string;
}

export interface FanoutResult {
  outboxRows: number;
  deliveriesCreated: number;
  jobsEnqueued: number;
}

export interface FanoutOptions {
  /** Limit the batch to specific events (used by tests and targeted requeues). */
  eventIds?: string[];
}

/**
 * Claims unsent outbox rows with SKIP LOCKED, fans them out to every active endpoint
 * subscribed to the event type, then enqueues one delivery job per pending delivery.
 *
 * Jobs use the delivery id as the BullMQ job id, so a relay that crashes between
 * enqueue and marking the outbox row sent re-enqueues nothing when it retries.
 */
export async function processOutboxBatch(
  limit: number,
  options: FanoutOptions = {},
): Promise<FanoutResult> {
  const claimed = await withTransaction(async (client) => {
    const rows = await client.query<ClaimedOutboxRow>(
      `SELECT o.id AS outbox_id, o.event_id
         FROM outbox o
        WHERE o.sent_at IS NULL
          AND ($2::uuid[] IS NULL OR o.event_id = ANY($2::uuid[]))
        ORDER BY o.id
        LIMIT $1
        FOR UPDATE OF o SKIP LOCKED`,
      [limit, options.eventIds ?? null],
    );

    if (rows.rows.length === 0) {
      return { outboxRows: [] as ClaimedOutboxRow[], deliveriesCreated: 0 };
    }

    const eventIds = [...new Set(rows.rows.map((row) => row.event_id))];
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO deliveries (event_id, endpoint_id, status, attempt)
       SELECT ev.id, ep.id, 'pending', 0
         FROM events ev
         JOIN endpoints ep
           ON ep.producer_id = ev.producer_id
          AND ep.active
          AND (ev.type = ANY(ep.event_types) OR '*' = ANY(ep.event_types))
        WHERE ev.id = ANY($1::uuid[])
       ON CONFLICT (event_id, endpoint_id) DO NOTHING
       RETURNING id`,
      [eventIds],
    );

    return { outboxRows: rows.rows, deliveriesCreated: inserted.rows.length };
  });

  if (claimed.outboxRows.length === 0) {
    return { outboxRows: 0, deliveriesCreated: 0, jobsEnqueued: 0 };
  }

  const eventIds = [...new Set(claimed.outboxRows.map((row) => row.event_id))];

  // Enqueue every pending delivery for the claimed events, not just the ones inserted
  // above: a previous attempt may have inserted rows and crashed before enqueueing.
  const pending = await query<{ id: string }>(
    "SELECT id FROM deliveries WHERE event_id = ANY($1::uuid[]) AND status = 'pending'",
    [eventIds],
  );

  if (pending.rows.length > 0) {
    await deliveriesQueue.addBulk(
      pending.rows.map((row) => ({
        name: "deliver",
        data: { deliveryId: row.id, v: 1 } satisfies DeliveryJobData,
        opts: { jobId: row.id },
      })),
    );
  }

  const outboxIds = claimed.outboxRows.map((row) => row.outbox_id);
  await query("UPDATE outbox SET sent_at = now() WHERE id = ANY($1::bigint[])", [
    outboxIds,
  ]);

  logger.debug(
    {
      outboxRows: claimed.outboxRows.length,
      deliveriesCreated: claimed.deliveriesCreated,
      jobsEnqueued: pending.rows.length,
    },
    "outbox batch fanned out",
  );

  return {
    outboxRows: claimed.outboxRows.length,
    deliveriesCreated: claimed.deliveriesCreated,
    jobsEnqueued: pending.rows.length,
  };
}
