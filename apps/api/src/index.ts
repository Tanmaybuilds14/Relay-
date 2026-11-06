import { once } from "node:events";
import http from "node:http";
import { env } from "@relay/config";
import { createLogger } from "@relay/observability";
import { closePool } from "@relay/db";
import { createApp } from "./app.js";
import { createMetricsApp } from "./metricsServer.js";

const logger = createLogger("api");

async function main(): Promise<void> {
  const handle = createApp();
  const metricsApp = createMetricsApp();

  const server = http.createServer(handle.app);
  const metricsServer = http.createServer(metricsApp);

  server.listen(env.API_PORT);
  metricsServer.listen(env.API_METRICS_PORT);
  await Promise.all([
    once(server, "listening"),
    once(metricsServer, "listening"),
  ]);

  logger.info(
    { port: env.API_PORT, metricsPort: env.API_METRICS_PORT },
    "api listening",
  );

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, "shutting down");

    metricsServer.close();
    server.close();

    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref();

    handle.close();
    await closePool();
    process.exit(0);
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  logger.error({ err: error }, "api failed to start");
  process.exit(1);
});
