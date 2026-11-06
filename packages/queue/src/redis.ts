import type { RedisOptions } from "ioredis";
import { env } from "@relay/config";

export function redisOptions(): RedisOptions {
  const url = new URL(env.REDIS_URL);
  const options: RedisOptions = { maxRetriesPerRequest: null };

  if (url.protocol === "rediss:") {
    options.tls = { rejectUnauthorized: false };
  }

  options.host = url.hostname || "127.0.0.1";
  options.port = Number(url.port) || 6379;

  const username = url.username ? decodeURIComponent(url.username) : "";
  if (username && username !== "default") {
    options.username = username;
  }

  if (url.password) {
    options.password = decodeURIComponent(url.password);
  }

  const dbIndex = url.pathname.slice(1);
  if (dbIndex) {
    options.db = Number(dbIndex);
  }

  return options;
}
