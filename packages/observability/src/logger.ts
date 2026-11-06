import pino from "pino";
import { env } from "@relay/config";

const redactPaths = [
  "authorization",
  "cookie",
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers['x-api-key']",
  "res.headers['set-cookie']",
  "apiKey",
  "*.apiKey",
  "apiKeyHash",
  "*.apiKeyHash",
  "secret",
  "*.secret",
  "previousSecret",
  "*.previousSecret",
  "password",
  "*.password",
  "token",
  "*.token",
  "payload",
  "*.payload",
  "body",
  "*.body",
];

export type Logger = ReturnType<typeof pino>;

export function createLogger(service: string): Logger {
  return pino({
    level: env.LOG_LEVEL,
    base: { service },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
    },
    serializers: {
      req: pino.stdSerializers.req,
      res: pino.stdSerializers.res,
      err: pino.stdSerializers.err,
    },
    redact: {
      paths: redactPaths,
      censor: "[redacted]",
    },
  });
}