import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, query } from "@relay/db";
import { encryptSecret } from "@relay/security";
import { resolveProducerForUser } from "../lib/auth-core.ts";

const producerId = randomUUID();
const linkedUid = `uid-${randomUUID()}`;
const cascadeProducerId = randomUUID();
const cascadeUid = `uid-${randomUUID()}`;
const apiKey = `rk_live_mapping_${randomUUID()}`;

after(async () => {
  await query("DELETE FROM producer_users WHERE firebase_uid IN ($1, $2)", [
    linkedUid,
    cascadeUid,
  ]);
  await query("DELETE FROM producers WHERE id IN ($1, $2)", [
    producerId,
    cascadeProducerId,
  ]);
  await closePool();
});

test("maps a Firebase uid to its producer and decrypts the stored API key", async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "mapping-test", randomUUID()],
  );
  await query(
    "INSERT INTO producer_users (firebase_uid, producer_id, api_key_encrypted) VALUES ($1, $2, $3)",
    [linkedUid, producerId, encryptSecret(apiKey)],
  );

  const mapped = await resolveProducerForUser(linkedUid);
  assert.equal(mapped?.producerId, producerId);
  assert.equal(mapped?.producerName, "mapping-test");
  assert.equal(mapped?.apiKey, apiKey);
});

test("returns null for a uid that is not linked", async () => {
  assert.equal(await resolveProducerForUser(`missing-${randomUUID()}`), null);
});

test("deleting the producer removes the user mapping", async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [cascadeProducerId, "mapping-cascade", randomUUID()],
  );
  await query(
    "INSERT INTO producer_users (firebase_uid, producer_id, api_key_encrypted) VALUES ($1, $2, $3)",
    [cascadeUid, cascadeProducerId, encryptSecret("rk_live_cascade")],
  );
  assert.equal((await resolveProducerForUser(cascadeUid))?.producerId, cascadeProducerId);

  await query("DELETE FROM producers WHERE id = $1", [cascadeProducerId]);
  assert.equal(await resolveProducerForUser(cascadeUid), null);
});
