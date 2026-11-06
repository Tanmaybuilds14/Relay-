import { query } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import {
  dlqSize,
  outboxLag,
  queueActive,
  queueDelayed,
  queueWaiting,
} from "@relay/observability";

export async function refreshMetrics(): Promise<void> {
  const lag = await query<{ lag: number }>(
    `SELECT COALESCE(EXTRACT(EPOCH FROM (now() - MIN(ev.created_at))), 0)::float AS lag
       FROM outbox o
       JOIN events ev ON ev.id = o.event_id
      WHERE o.sent_at IS NULL`,
  );
  outboxLag.set(Number(lag.rows[0]?.lag ?? 0));

  const counts = await deliveriesQueue.getJobCounts("waiting", "active", "delayed");
  queueWaiting.set(Number(counts.waiting ?? 0));
  queueActive.set(Number(counts.active ?? 0));
  queueDelayed.set(Number(counts.delayed ?? 0));

  const dead = await query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM deliveries WHERE status = 'dead'",
  );
  dlqSize.set(dead.rows[0]?.count ?? 0);
}
