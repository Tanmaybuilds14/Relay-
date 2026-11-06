import { createServer, type Server } from "node:http";
import { env } from "@relay/config";
import { renderMetrics } from "@relay/observability";

export function startRelayMetricsServer(): Server {
  return createServer((_req, res) => {
    void renderMetrics()
      .then(({ body, contentType }) => {
        res.writeHead(200, { "content-type": contentType });
        res.end(body);
      })
      .catch(() => {
        res.writeHead(500, { "content-type": "text/plain" });
        res.end("metrics unavailable");
      });
  }).listen(env.RELAY_METRICS_PORT, "0.0.0.0");
}
