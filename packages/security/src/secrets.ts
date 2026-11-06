import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { env } from "@relay/config";
import { error } from "node:console";

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

const key = Buffer.from(env.SECRETS_ENCRYPTION_KEY, "base64");
const keyId = createHash("sha256").update(key).digest("hex").slice(0, 12);

export function getEncryptionKeyId(): string {
  return keyId;
}

export function generateEndpointSecret(): string {
  return `whsec_${randomBytes(32).toString("base64")}`;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf-8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    keyId,
    iv.toString("base64"),
    tag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 5) {
    throw new Error("invalid encrypted secret format");
  }

  const [version, encryptedKeyId, ivPart, tagPart, ciphertextPart] = parts;

  if (version !== VERSION) {
    throw new Error(`unsupported secret version: ${String(version)}`);
  }
  if (encryptedKeyId !== keyId) {
    throw new Error("secret was encrypted with a different key");
  }

  const iv = Buffer.from(ivPart, "base64");
  const tag = Buffer.from(tagPart, "base64");
  const ciphertext = Buffer.from(ciphertextPart, "base64");

  if (iv.length !== IV_BYTES) {
    throw new Error("invalid encrypted secret IV");
  }
  if (tag.length !== TAG_BYTES) {
    throw new Error("invalid encrypted secret tag");
  }

  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return plaintext.toString("utf8");
  } catch {
    throw new Error("failed to decrypt secret");
  }
}