import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@relay/config";

/**
 * Producer API keys.
 *
 * The plaintext is `rk_live_` + 256 random bits (base64url). Only an HMAC-SHA256
 * digest is persisted on the producer; the dashboard additionally stores the
 * plaintext encrypted for the mapped operator so it can sign server-side API calls.
 */
export function generateApiKey(): string {
  return `rk_live_${randomBytes(32).toString("base64url")}`;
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
