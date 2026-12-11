import { query } from "@relay/db";
import { deliveriesQueue, type DeliveryJobData } from "@relay/queue";
import { createLogger } from "@relay/observability";

const logger = createLogger("relay.sweeper");

/** A pending delivery with no attempt for this long may have lost its queue job. */
export const SWEEP_STALE_SECONDS = 15 * 60;
export const SWEEP_BATCH = 100;

const LIVE_JOB_STATES = new Set([
  "waiting",
  "waiting-children",
  "delayed",
  "active",
  "prioritized",
]);

/**
 * A long retry backoff looks exactly like a lost job to SQL. Ask the queue first:
 * a delivery that still has a waiting, delayed or active job is not stale, and
 * re-enqueueing it would fire an attempt ahead of its schedule.
 */
async function hasLiveJob(deliveryId: string): Promise<boolean> {
  const job = await deliveriesQueue.getJob(deliveryId);
  if (!job) {
    return false;
  }
  return LIVE_JOB_STATES.has(await job.getState());
}

export async function sweepPendingDeliveries(
  staleSeconds = SWEEP_STALE_SECONDS,
): Promise<number> {
  const stale = await query<{ id: string }>(
    `SELECT d.id
       FROM deliveries d
      WHERE d.status = 'pending'
        AND d.updated_at < now() - make_interval(secs => $1::double precision)
        AND NOT EXISTS (
          SELECT 1 FROM delivery_attempts da
           WHERE da.delivery_id = d.id
             AND da.created_at > now() - make_interval(secs => $1::double precision)
        )
      ORDER BY d.updated_at
      LIMIT $2`,
    [staleSeconds, SWEEP_BATCH],
  );

  if (stale.rows.length === 0) {
    return 0;
  }

  const lost: { id: string }[] = [];
  for (const row of stale.rows) {
    if (!(await hasLiveJob(row.id))) {
      lost.push(row);
    }
  }
  if (lost.length === 0) {
    return 0;
  }

  // Stable per-delivery job id (colon-free: BullMQ rejects most ":" ids) so repeated
  // sweeps while a sweep job is still queued collapse instead of piling up duplicates.
  await deliveriesQueue.addBulk(
    lost.map((row) => ({
      name: "deliver",
      data: { deliveryId: row.id, v: 1 } satisfies DeliveryJobData,
      opts: { jobId: `${row.id}-sweep` },
    })),
  );

  logger.warn({ count: lost.length }, "re-enqueued stale pending deliveries");
  return lost.length;
}
