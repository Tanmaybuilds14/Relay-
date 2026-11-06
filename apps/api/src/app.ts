import express from "express";
import type { NextFunction, Request, Response } from "express";
import { createLogger, ingestLatency } from "@relay/observability";
import { query } from "@relay/db";
import { HttpError } from "./httpErrors.js";
import { requireApiKey } from "./middleware/apiKey.js";
import { createRateLimiter, type RateLimiter } from "./middleware/rateLimit.js";
import { eventsRouter } from "./routes/events.js";
import { endpointsRouter } from "./routes/endpoints.js";
import { deliveriesRouter } from "./routes/deliveries.js";
import { metricsRouter } from "./routes/metrics.js";

const logger = createLogger("api");

interface Express5Error extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

export interface AppHandle {
  app: express.Express;
  close: () => void;
}

export function createApp(): AppHandle {
  const app = express();
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    const startedAtNs = process.hrtime.bigint();
    res.on("finish", () => {
      const seconds = Number(process.hrtime.bigint() - startedAtNs) / 1e9;
      const route = req.route?.path;
      if (route) {
        ingestLatency.observe(
          { route, status: String(res.statusCode) },
          seconds,
        );
      }
      logger.info(
        {
          method: req.method,
          url: req.url,
          status: res.statusCode,
          durationMs: Math.round(seconds * 1000),
        },
        "request",
      );
    });
    next();
  });

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/readyz", async (_req, res) => {
    try {
      await query("SELECT 1");
      res.json({ status: "ready" });
    } catch (error) {
      logger.error({ err: error }, "readyz check failing");
      res.status(503).json({ status: "unready" });
    }
  });

  app.use(express.json({ limit: "256kb" }));

  const limiter: RateLimiter = createRateLimiter();
  app.use("/v1", requireApiKey, limiter.middleware);
  app.use("/v1", eventsRouter, endpointsRouter, deliveriesRouter, metricsRouter);

  app.use("/v1", (req, _res, next) => {
    next(new HttpError(404, `no route for ${req.method} /v1${req.url}`));
  });

  app.use((_req: Request, _res: Response, next: NextFunction) => {
    next(new HttpError(404, "not found"));
  });

  app.use(
    (
      error: unknown,
      req: Request,
      res: Response,
      _next: NextFunction,
    ): void => {
      if (error instanceof HttpError) {
        res.status(error.status).json({
          error: error.message,
          ...(error.details !== undefined
            ? { details: error.details }
            : {}),
        });
        return;
      }

      const err = error as Express5Error | undefined;
      if (err?.type === "entity.too.large") {
        res.status(413).json({ error: "request body exceeds 256 KB" });
        return;
      }
      if (err?.type === "entity.parse.failed") {
        res.status(400).json({ error: "invalid JSON body" });
        return;
      }
      if (typeof err?.status === "number" && err.status >= 400 && err.status < 600) {
        res.status(err.status).json({ error: err.message ?? "request failed" });
        return;
      }

      logger.error({ err: error, url: req.url }, "unhandled request error");
      res.status(500).json({ error: "internal server error" });
    },
  );

  return {
    app,
    close: () => {
      limiter.close();
    },
  };
}
