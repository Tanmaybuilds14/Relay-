import { createHmac } from "node:crypto";

export function webhookSignature(
  secret: string,
  id: string,
  timestamp: string,
  body: string,
): string {
  const mac = createHmac("sha256", secret)
    .update(`${id}.${timestamp}.${body}`, "utf8")
    .digest("base64");
  return `v1,${mac}`;
}

export function webhookSignatures(
  secret: string,
  previousSecret: string | undefined,
  id: string,
  timestamp: string,
  body: string,
): string {
  const signatures = [webhookSignature(secret, id, timestamp, body)];
  if (previousSecret) {
    signatures.push(webhookSignature(previousSecret, id, timestamp, body));
  }
  return signatures.join(" ");
}
