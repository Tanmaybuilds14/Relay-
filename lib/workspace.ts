import "server-only";
import { query, withTransaction } from "@relay/db/client";
import {
  decryptSecret,
  encryptSecret,
  generateApiKey,
  hashApiKey,
} from "@relay/security";
import { getAuthState } from "./auth";
import type { AuthState } from "./auth";
import type { Operator } from "./auth-core";

export interface Workspace {
  producerId: string;
  name: string;
  apiKey: string;
  apiKeyRotatedAt: string | null;
  createdAt: string;
  operator: Operator;
  operators: number;
}

interface WorkspaceRow {
  id: string;
  name: string;
  created_at: Date;
  api_key_rotated_at: Date | null;
  operator_count: number;
}

/**
 * Resolves the producer behind the current dashboard session.
 *
 * Firebase sessions are scoped through `producer_users`; the local development
 * operator is scoped by looking up the hash of RELAY_API_KEY, so there is exactly
 * one query path per mode and never a client-supplied producer id.
 */
export async function getWorkspace(
  state?: AuthState,
): Promise<Workspace | null> {
  // Pages already resolved the session; passing it avoids a second token check.
  const auth = state ?? (await getAuthState());
  if (auth.kind !== "ready") {
    return null;
  }

  const rows =
    auth.operator.mode === "local-dev"
      ? await query<WorkspaceRow>(
          `SELECT p.id, p.name, p.created_at, p.api_key_rotated_at,
                  (SELECT count(*)::int FROM producer_users pu WHERE pu.producer_id = p.id) AS operator_count
             FROM producers p
            WHERE p.api_key_hash = $1`,
          [hashApiKey(auth.apiKey)],
        )
      : await query<WorkspaceRow>(
          `SELECT p.id, p.name, p.created_at, p.api_key_rotated_at,
                  (SELECT count(*)::int FROM producer_users pu WHERE pu.producer_id = p.id) AS operator_count
             FROM producer_users pu
             JOIN producers p ON p.id = pu.producer_id
            WHERE pu.firebase_uid = $1`,
          [auth.operator.uid],
        );

  const row = rows.rows[0];
  if (!row) {
    return null;
  }

  return {
    producerId: row.id,
    name: row.name,
    apiKey: auth.apiKey,
    apiKeyRotatedAt: row.api_key_rotated_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    operator: auth.operator,
    operators: Number(row.operator_count ?? 0),
  };
}

export async function renameProducer(name: string): Promise<void> {
  const workspace = await getWorkspace();
  if (!workspace) {
    throw new Error("No workspace is available for this session.");
  }
  await query("UPDATE producers SET name = $2 WHERE id = $1", [
    workspace.producerId,
    name,
  ]);
}

/**
 * Rotates the producer key and re-encrypts it for every operator mapped to the
 * producer. The old key stops authenticating immediately, which is the point.
 */
export async function rotateApiKeyForWorkspace(): Promise<{
  apiKey: string;
  rotatedAt: string;
}> {
  const workspace = await getWorkspace();
  if (!workspace) {
    throw new Error("No workspace is available for this session.");
  }
  if (workspace.operator.mode === "local-dev") {
    throw new Error(
      "The local development operator authenticates with RELAY_API_KEY, so the dashboard cannot rotate its key. Update RELAY_API_KEY in .env instead.",
    );
  }

  const apiKey = generateApiKey();
  const encrypted = encryptSecret(apiKey);

  const rotatedAt = await withTransaction(async (client) => {
    const updated = await client.query<{ api_key_rotated_at: Date }>(
      "UPDATE producers SET api_key_hash = $2, api_key_rotated_at = now() WHERE id = $1 RETURNING api_key_rotated_at",
      [workspace.producerId, hashApiKey(apiKey)],
    );
    await client.query(
      "UPDATE producer_users SET api_key_encrypted = $2 WHERE producer_id = $1",
      [workspace.producerId, encrypted],
    );
    return updated.rows[0].api_key_rotated_at;
  });

  return { apiKey, rotatedAt: rotatedAt.toISOString() };
}

class MappingRaceError extends Error {}

/**
 * Creates a producer for a newly verified Firebase user and stores the encrypted
 * key for the dashboard. Called only from the sign-up route after token verification.
 */
export async function provisionProducerForUser(input: {
  uid: string;
  email: string | null;
  name: string;
}): Promise<{ producerId: string; created: boolean }> {
  const existing = await query<{ producer_id: string }>(
    "SELECT producer_id FROM producer_users WHERE firebase_uid = $1",
    [input.uid],
  );
  if (existing.rows[0]) {
    return { producerId: existing.rows[0].producer_id, created: false };
  }

  const apiKey = generateApiKey();
  const encrypted = encryptSecret(apiKey);

  try {
    return await withTransaction(async (client) => {
      const producer = await client.query<{ id: string }>(
        `INSERT INTO producers (name, api_key_hash, api_key_rotated_at)
         VALUES ($1, $2, now())
         RETURNING id`,
        [input.name, hashApiKey(apiKey)],
      );
      const producerId = producer.rows[0].id;

      // A concurrent sign-up can claim the uid first. The insert then adds no row,
      // so throw to roll back and drop the producer this transaction just created.
      const linked = await client.query(
        `INSERT INTO producer_users (firebase_uid, producer_id, api_key_encrypted)
         VALUES ($1, $2, $3)
         ON CONFLICT (firebase_uid) DO NOTHING`,
        [input.uid, producerId, encrypted],
      );
      if (linked.rowCount === 0) {
        throw new MappingRaceError();
      }

      return { producerId, created: true };
    });
  } catch (error) {
    if (!(error instanceof MappingRaceError)) {
      throw error;
    }
    const rows = await query<{ producer_id: string }>(
      "SELECT producer_id FROM producer_users WHERE firebase_uid = $1",
      [input.uid],
    );
    const winner = rows.rows[0];
    if (!winner) {
      throw error;
    }
    return { producerId: winner.producer_id, created: false };
  }
}

/** Verifies a stored key can still be decrypted (used by the profile diagnostics). */
export function canReadStoredKey(encrypted: string): boolean {
  try {
    decryptSecret(encrypted);
    return true;
  } catch {
    return false;
  }
}
