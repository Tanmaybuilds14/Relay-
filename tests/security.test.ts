import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decryptSecret,
  encryptSecret,
  generateEndpointSecret,
  getEncryptionKeyId,
} from "@relay/security";

test("encrypt/decrypt round-trips unicode and long values", () => {
  const value = "whsec_✓/" + "x".repeat(500);
  assert.equal(decryptSecret(encryptSecret(value)), value);
});

test("encryption uses a fresh IV so ciphertexts differ", () => {
  const first = encryptSecret("same-value");
  const second = encryptSecret("same-value");
  assert.notEqual(first, second);
  assert.equal(decryptSecret(first), decryptSecret(second));
});

test("tampered ciphertext fails authentication", () => {
  const parts = encryptSecret("whsec_tamper").split(":");
  const ciphertext = Buffer.from(parts[4], "base64");
  ciphertext[0] ^= 0xff;
  parts[4] = ciphertext.toString("base64");
  assert.throws(() => decryptSecret(parts.join(":")), /failed to decrypt secret/);
});

test("a payload encrypted with a different key id is rejected", () => {
  const parts = encryptSecret("whsec_rotate").split(":");
  parts[1] = "differentkeyid";
  assert.throws(() => decryptSecret(parts.join(":")), /different key/);
});

test("malformed payloads are rejected", () => {
  assert.throws(() => decryptSecret("v1:only:three"), /invalid encrypted secret format/);
});

test("endpoint secrets are unique and prefixed", () => {
  const first = generateEndpointSecret();
  const second = generateEndpointSecret();
  assert.match(first, /^whsec_/);
  assert.notEqual(first, second);
  assert.equal(getEncryptionKeyId().length, 12);
});
