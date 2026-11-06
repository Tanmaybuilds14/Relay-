import type { RequestHandler } from "express";
import { Redis } from "ioredis";
import { env } from "@relay/config";
import { redisOptions } from "@relay/queue";
import { createLogger } from "@relay/observability";
import { HttpError } from "../httpErrors.js";

const logger = createLogger("api.ratelimit");

const WINDOW_MS = 60_000;

export interface RateLimiter {
  middleware: RequestHandler;
  close: () => void;
}

export function createRateLimiter(): RateLimiter {
  const redis = new Redis(redisOptions());

  const middleware: RequestHandler = async (req, res, next) => {
    try {
      const producer = req.producer;
      if (!producer) {
        throw new HttpError(500, "rate limiter ran before authentication");
      }

      const bucket = Math.floor(Date.now() / WINDOW_MS);
      const key = `rl:${producer.id}:${bucket}`;

      const count = await redis.incr(key);
      await redis.expire(key, WINDOW_MS / 1000, "NX");

      res.setHeader("ratelimit-limit", String(env.RATE_LIMIT_PER_MIN));
      res.setHeader(
        "ratelimit-remaining",
        String(Math.max(env.RATE_LIMIT_PER_MIN - count, 0)),
      );

      if (count > env.RATE_LIMIT_PER_MIN) {
        const resetSeconds = Math.ceil(
          (WINDOW_MS - (Date.now() % WINDOW_MS)) / 1000,
        );
        res.setHeader("retry-after", String(resetSeconds));
        throw new HttpError(429, "rate limit exceeded");
      }

      next();
    } catch (error) {
      if (error instanceof HttpError) {
        next(error);
        return;
      }
      logger.error({ err: error }, "rate limiter redis failure");
      next(new HttpError(503, "rate limiter unavailable"));
    }
  };

  return {
    middleware,
    close: () => {
      redis.disconnect();
    },
  };
}
