// Subpath import: the package root also exports the migration runner, whose SQL
// directory cannot be bundled by the Next server compiler.
import { query } from "@relay/db/client";
import { decryptSecret } from "@relay/security";
import type { FirebaseIdentity } from "./firebase.ts";

export interface MappedProducer {
  producerId: string;
  producerName: string;
  apiKey: string;
}

export interface Operator {
  uid: string;
  email: string | null;
  mode: "local-dev" | "firebase";
}

/**
 * Resolves the producer a verified Firebase user may operate.
 *
 * The mapping is a row in `producer_users`. The producer API key was generated when
 * the uid was linked (`pnpm --filter @relay/api link-user`) and is stored encrypted,
 * so it never reaches the browser and is not duplicated in configuration.
 */
export async function resolveProducerForUser(
  firebaseUid: string,
): Promise<MappedProducer | null> {
  const rows = await query<{
    producer_id: string;
    name: string;
    api_key_encrypted: string;
  }>(
    `SELECT pu.producer_id, p.name, pu.api_key_encrypted
       FROM producer_users pu
       JOIN producers p ON p.id = pu.producer_id
      WHERE pu.firebase_uid = $1`,
    [firebaseUid],
  );

  const row = rows.rows[0];
  if (!row) {
    return null;
  }

  return {
    producerId: row.producer_id,
    producerName: row.name,
    apiKey: decryptSecret(row.api_key_encrypted),
  };
}

export function operatorFromIdentity(identity: FirebaseIdentity): Operator {
  return { uid: identity.uid, email: identity.email, mode: "firebase" };
}
