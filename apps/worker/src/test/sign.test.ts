import { test } from "node:test";
import assert from "node:assert/strict";
import { webhookSignature, webhookSignatures } from "../sign.js";

const SECRET = "whsec_ReferenceSecretForVectorNotReal";
const ID = "msg_p5jXN8AQQ9h";
const TS = "1436418039";
const BODY = '{"type":"order.paid","payload":{"orderId":7}}';
const EXPECTED = "s4cgAINUE3jP8DrZOCnRmftm2Nic08ANhGnMOCPEaxA=";

test("webhookSignature matches the reference HMAC vector", () => {
  assert.equal(webhookSignature(SECRET, ID, TS, BODY), `v1,${EXPECTED}`);
});

test("webhookSignature rejects a tampered body", () => {
  const tampered = '{"type":"order.paid","payload":{"orderId":8}}';
  assert.notEqual(webhookSignature(SECRET, ID, TS, tampered), `v1,${EXPECTED}`);
});

test("webhookSignature changes with a different secret", () => {
  assert.notEqual(webhookSignature("whsec_other", ID, TS, BODY), `v1,${EXPECTED}`);
});

test("webhookSignatures emits signatures for both secrets during rotation", () => {
  const current = "whsec_current";
  const previous = "whsec_previous";
  const value = webhookSignatures(current, previous, ID, TS, BODY);

  const parts = value.split(" ");
  assert.equal(parts.length, 2);
  assert.equal(parts[0], webhookSignature(current, ID, TS, BODY));
  assert.equal(parts[1], webhookSignature(previous, ID, TS, BODY));
  assert.notEqual(parts[0], parts[1]);
});

test("webhookSignatures emits one signature without previous secret", () => {
  const value = webhookSignatures("whsec_only", undefined, ID, TS, BODY);
  assert.equal(value, webhookSignature("whsec_only", ID, TS, BODY));
  assert.match(value, /^v1,/);
});
