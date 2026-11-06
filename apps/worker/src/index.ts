import { Worker } from "bullmq";
import { env } from "@relay/config";
import { closePool } from "@relay/db";
import { redisOptions, deliveriesQueueName, type DeliveryJobData } from "@relay/queue";
import { createLogger, stalledJobs } from "@relay/observability";
import { startRetryDelay } from "./backoff.js";
import { breaker } from "./circuitBreaker.js";
import { deliverOnce } from "./deliver.js";
import { startWorkerMetricsServer } from "./metricsServer.js";

const logger = createLogger("worker");

const worker = new Worker<DeliveryJobData>(
  deliveriesQueueName,
  async (job, token) => deliverOnce(job, token),
  {
    connection: redisOptions(),
    concurrency: env.WORKER_CONCURRENCY,
    settings: { backoffStrategy: (attemptsMade) => startRetryDelay(attemptsMade) },
  },
);

worker.on("stalled", () => {
  stalledJobs.inc();
  logger.warn("job marked as stalled");
});

worker.on("error", (error) => {
  logger.error({ err: error }, "worker error");
});

worker.on("failed", (job, error) => {
  logger.warn(
    {
      jobId: job?.id,
      deliveryId: job?.data.deliveryId,
      attemptsMade: job?.attemptsMade,
      err: error,
    },
    "delivery job failed; BullMQ will retry per backoff strategy",
  );
});

startWorkerMetricsServer();
logger.info(
  { concurrency: env.WORKER_CONCURRENCY, metricsPort: env.WORKER_METRICS_PORT },
  "worker listening",
);

let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, "shutting down worker");
  const force = setTimeout(() => process.exit(1), 25_000);
  force.unref();
  try {
    await worker.close();
    breaker.close();
    await closePool();
  } catch (error) {
    logger.error({ err: error }, "error during worker shutdown");
  } finally {
    logger.info("worker shut down");
    process.exit(0);
  }
}

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
