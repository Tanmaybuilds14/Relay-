import express from "express";
import { renderMetrics } from "@relay/observability";

export function createMetricsApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");

  app.get("/metrics", async (_req, res) => {
    const rendered = await renderMetrics();
    res.set("content-type", rendered.contentType);
    res.send(rendered.body);
  });

  return app;
}
