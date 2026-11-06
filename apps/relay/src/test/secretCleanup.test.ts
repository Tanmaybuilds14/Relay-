import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { closePool, query } from "@relay/db";
import { clearExpiredPreviousSecrets } from "../jobs/secretCleanup.js";

const producerId = randomUUID();
const expiredEndpointId = randomUUID();
const freshEndpointId = randomUUID();

after(async () => {
  await query("DELETE FROM endpoints WHERE id = ANY($1::uuid[])", [
    [expiredEndpointId, freshEndpointId],
  ]);
  await query("DELETE FROM producers WHERE id = $1", [producerId]);
  await closePool();
});

test("clears only previous secrets older than the rotation window", async () => {
  await query(
    "INSERT INTO producers (id, name, api_key_hash) VALUES ($1, $2, $3)",
    [producerId, "secret-cleanup-test", randomUUID()],
  );
  await query(
    `INSERT INTO endpoints
       (id, producer_id, url, event_types, secret, previous_secret, previous_secret_set_at)
     VALUES
       ($1, $3, $4, $5::text[], 'current-1', 'previous-1', now() - interval '25 hours'),
       ($2, $3, $6, $5::text[], 'current-2', 'previous-2', now() - interval '1 hour')`,
    [
      expiredEndpointId,
      freshEndpointId,
      producerId,
      "https://example.com/expired",
      ["order.paid"],
      "https://example.com/fresh",
    ],
  );

  const cleared = await clearExpiredPreviousSecrets(24);
  assert.equal(cleared, 1, "only the expired rotation is cleared");

  const rows = await query<{
    id: string;
    previous_secret: string | null;
    previous_secret_set_at: Date | null;
  }>(
    "SELECT id, previous_secret, previous_secret_set_at FROM endpoints WHERE id = ANY($1::uuid[]) ORDER BY id",
    [[expiredEndpointId, freshEndpointId]],
  );
  const expired = rows.rows.find((row) => row.id === expiredEndpointId);
  const fresh = rows.rows.find((row) => row.id === freshEndpointId);

  assert.equal(expired?.previous_secret, null);
  assert.equal(expired?.previous_secret_set_at, null);
  assert.equal(fresh?.previous_secret, "previous-2");
  assert.ok(fresh?.previous_secret_set_at);
});
