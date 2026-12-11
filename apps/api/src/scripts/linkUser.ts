import { randomUUID } from "node:crypto";
import { closePool, withTransaction } from "@relay/db";
import { encryptSecret } from "@relay/security";
import { generateApiKey, hashApiKey } from "../lib/apiKeys.js";

/**
 * Links a Firebase user to a producer for the dashboard.
 *
 *   pnpm --filter @relay/api link-user -- --uid <firebase uid> --producer <producer uuid>
 *
 * The producer gets a fresh API key: its hash goes to `producers.api_key_hash` (the
 * API still authenticates with hashes only) and the encrypted plaintext goes to every
 * `producer_users` row of that producer, so all its operators call the API with the
 * current key. Neither value is printed; re-run with another uid to grant a second
 * operator access.
 */

function argument(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function main(): Promise<void> {
  const uid = argument("uid")?.trim();
  if (!uid) {
    throw new Error("missing --uid <firebase uid>");
  }

  const producerId = argument("producer")?.trim();
  if (!producerId || !UUID_PATTERN.test(producerId)) {
    throw new Error("missing or invalid --producer <producer uuid>");
  }

  const apiKey = generateApiKey();
  const encrypted = encryptSecret(apiKey);

  const producerName = await withTransaction(async (client) => {
    const producer = await client.query<{ name: string }>(
      "UPDATE producers SET api_key_hash = $2, api_key_rotated_at = now() WHERE id = $1 RETURNING name",
      [producerId, hashApiKey(apiKey)],
    );
    if (producer.rows.length === 0) {
      throw new Error(`producer ${producerId} not found`);
    }

    await client.query(
      `INSERT INTO producer_users (firebase_uid, producer_id, api_key_encrypted)
       VALUES ($1, $2, $3)
       ON CONFLICT (firebase_uid)
       DO UPDATE SET producer_id = EXCLUDED.producer_id,
                     api_key_encrypted = EXCLUDED.api_key_encrypted`,
      [uid, producerId, encrypted],
    );

    // The key just changed for the whole producer, so every other operator needs
    // the new ciphertext; otherwise their dashboard keeps a key that no longer works.
    await client.query(
      "UPDATE producer_users SET api_key_encrypted = $2 WHERE producer_id = $1 AND firebase_uid <> $3",
      [producerId, encrypted, uid],
    );

    return producer.rows[0].name;
  });

  console.log(`linked ${uid} -> ${producerName} (${producerId})`);
  console.log(
    `correlation ${randomUUID()}: the producer's previous key is invalidated and the new key is stored encrypted for the dashboard only`,
  );

  await closePool();
}

main().catch(async (error) => {
  console.error(
    "link-user failed:",
    error instanceof Error ? error.message : error,
  );
  await closePool().catch(() => undefined);
  process.exit(1);
});
