import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@relay/config";

export function generateApiKey(): string {
  return `rk_live_${randomBytes(32).toString("base64")}`;
}

export function hashApiKey(token: string): string {
  return createHmac("sha256", env.API_KEY_PEPPER).update(token).digest("hex");
}

export function verifyApiKeyHash(token: string, storedHash: string): boolean {
  const computed = Buffer.from(hashApiKey(token), "utf8");
  const stored = Buffer.from(storedHash, "utf8");
  if (computed.length !== stored.length) {
    return false;
  }
  return timingSafeEqual(computed, stored);
}
