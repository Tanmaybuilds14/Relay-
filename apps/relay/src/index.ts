import { env } from "@relay/config";
import { closePool } from "@relay/db";
import { deliveriesQueue } from "@relay/queue";
import { createLogger } from "@relay/observability";
import { processOutboxBatch } from "./fanout.js";
import { refreshMetrics } from "./metrics.js";
import { startRelayMetricsServer } from "./metricsServer.js";
import { sweepPendingDeliveries } from "./jobs/sweeper.js";
import { runRetention } from "./jobs/retention.js";
import { clearExpiredPreviousSecrets } from "./jobs/secretCleanup.js";

const logger = createLogger("relay");

const METRICS_INTERVAL_MS = 5_000;
const SWEEP_INTERVAL_MS = 60_000;
const RETENTION_INTERVAL_MS = 24 * 60 * 60 * 1000;

let shuttingDown = false;
let pollTimer: NodeJS.Timeout | undefined;

async function poll(): Promise<void> {
  if (shuttingDown) {
    return;
  }
  try {
    const result = await processOutboxBatch(env.RELAY_BATCH);
    if (result.outboxRows > 0) {
      logger.debug(result, "outbox batch processed");
    }
  } catch (error) {
    logger.error({ err: error }, "outbox poll failed");
  }
  if (!shuttingDown) {
    pollTimer = setTimeout(() => void poll(), env.RELAY_POLL_MS);
  }
}

function every(intervalMs: number, label: string, task: () => Promise<unknown>): NodeJS.Timeout {
  return setInterval(() => {
    if (shuttingDown) {
      return;
    }
    void task().catch((error) => {
      logger.error({ err: error }, `${label} failed`);
    });
  }, intervalMs);
}

async function main(): Promise<void> {
  const metricsServer = startRelayMetricsServer();
  logger.info(
    {
      pollMs: env.RELAY_POLL_MS,
      batch: env.RELAY_BATCH,
      metricsPort: env.RELAY_METRICS_PORT,
    },
    "relay listening",
  );

  // Recover work orphaned by the previous process before the regular sweep cadence starts.
  void sweepPendingDeliveries().catch((error) => {
    logger.error({ err: error }, "initial sweep failed");
  });
  void refreshMetrics().catch((error) => {
    logger.error({ err: error }, "initial metrics refresh failed");
  });

  const metricsTimer = every(METRICS_INTERVAL_MS, "metrics refresh", refreshMetrics);
  const sweepTimer = every(SWEEP_INTERVAL_MS, "sweeper", sweepPendingDeliveries);
  const retentionTimer = every(RETENTION_INTERVAL_MS, "retention", async () => {
    await runRetention();
    await clearExpiredPreviousSecrets();
  });

  void poll();

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, "shutting down relay");

    clearTimeout(pollTimer);
    clearInterval(metricsTimer);
    clearInterval(sweepTimer);
    clearInterval(retentionTimer);
    metricsServer.close();

    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref();

    try {
      await deliveriesQueue.close();
      await closePool();
    } catch (error) {
      logger.error({ err: error }, "error during relay shutdown");
    } finally {
      process.exit(0);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  logger.error({ err: error }, "relay failed to start");
  process.exit(1);
});
