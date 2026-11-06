import { withTransaction } from "@relay/db";
import { createLogger } from "@relay/observability";

const logger = createLogger("relay.retention");

export const ATTEMPT_RETENTION_DAYS = 30;
export const EVENT_RETENTION_DAYS = 90;
export const OUTBOX_RETENTION_HOURS = 24;

export interface RetentionResult {
  attemptsDeleted: number;
  outboxDeleted: number;
  deliveriesDeleted: number;
  eventsDeleted: number;
}

export async function runRetention(): Promise<RetentionResult> {
  const result = await withTransaction(async (client) => {
    const attempts = await client.query(
      "DELETE FROM delivery_attempts WHERE created_at < now() - make_interval(days => $1::int)",
      [ATTEMPT_RETENTION_DAYS],
    );

    const outbox = await client.query(
      `DELETE FROM outbox
        WHERE sent_at IS NOT NULL
          AND sent_at < now() - make_interval(hours => $1::int)`,
      [OUTBOX_RETENTION_HOURS],
    );

    // Attempts are pruned first; a delivery that still has an attempt row (for example
    // a recently replayed 90-day-old event) is left in place and keeps its event alive.
    const deliveries = await client.query(
      `DELETE FROM deliveries d
        USING events ev
        WHERE d.event_id = ev.id
          AND ev.created_at < now() - make_interval(days => $1::int)
          AND d.updated_at < now() - make_interval(days => $1::int)
          AND NOT EXISTS (
            SELECT 1 FROM delivery_attempts da WHERE da.delivery_id = d.id
          )`,
      [EVENT_RETENTION_DAYS],
    );

    const events = await client.query(
      `DELETE FROM events ev
        WHERE ev.created_at < now() - make_interval(days => $1::int)
          AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.event_id = ev.id)
          AND NOT EXISTS (SELECT 1 FROM outbox o WHERE o.event_id = ev.id)`,
      [EVENT_RETENTION_DAYS],
    );

    return {
      attemptsDeleted: attempts.rowCount ?? 0,
      outboxDeleted: outbox.rowCount ?? 0,
      deliveriesDeleted: deliveries.rowCount ?? 0,
      eventsDeleted: events.rowCount ?? 0,
    };
  });

  logger.info(result, "retention pruned rows");
  return result;
}
