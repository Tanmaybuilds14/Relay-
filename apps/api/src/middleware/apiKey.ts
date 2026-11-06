import type { RequestHandler } from "express";
import { query } from "@relay/db";
import { createLogger } from "@relay/observability";
import { HttpError } from "../httpErrors.js";
import { hashApiKey, verifyApiKeyHash } from "../lib/apiKeys.js";

declare module "express-serve-static-core" {
  interface Request {
    producer?: { id: string; name: string };
  }
}

const logger = createLogger("api.auth");

export const requireApiKey: RequestHandler = async (req, res, next) => {
  try {
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ")
      ? header.slice("Bearer ".length).trim()
      : "";

    if (
      !token.startsWith("rk_live_") ||
      token.length < 20 ||
      token.length > 200
    ) {
      throw new HttpError(401, "invalid or missing API key");
    }

    const rows = await query<{
      id: string;
      name: string;
      api_key_hash: string;
    }>("SELECT id, name, api_key_hash FROM producers WHERE api_key_hash = $1", [
      hashApiKey(token),
    ]);

    const producer = rows.rows[0];
    if (!producer || !verifyApiKeyHash(token, producer.api_key_hash)) {
      logger.warn({ ip: req.ip }, "rejected API key");
      throw new HttpError(401, "invalid or missing API key");
    }

    req.producer = { id: producer.id, name: producer.name };
    next();
  } catch (error) {
    next(error);
  }
};

export const requireProducer: RequestHandler = (req, _res, next) => {
  if (!req.producer) {
    next(new HttpError(500, "route ran without producer authentication"));
    return;
  }
  next();
};

export function getProducer(req: { producer?: { id: string; name: string } }): {
  id: string;
  name: string;
} {
  if (!req.producer) {
    throw new HttpError(500, "route ran without producer authentication");
  }
  return req.producer;
}
