import { query } from "@relay/db";
import { createLogger } from "@relay/observability";

const logger = createLogger("relay.secret-cleanup");

/** Both signatures are sent for 24h after a rotation, then the old secret is dropped. */
export const PREVIOUS_SECRET_TTL_HOURS = 24;

export async function clearExpiredPreviousSecrets(
  ttlHours = PREVIOUS_SECRET_TTL_HOURS,
): Promise<number> {
  const result = await query(
    `UPDATE endpoints
        SET previous_secret = NULL, previous_secret_set_at = NULL
      WHERE previous_secret IS NOT NULL
        AND previous_secret_set_at IS NOT NULL
        AND previous_secret_set_at < now() - make_interval(hours => $1::int)`,
    [ttlHours],
  );

  const cleared = result.rowCount ?? 0;
  if (cleared > 0) {
    logger.info({ cleared }, "cleared expired previous secrets");
  }
  return cleared;
}
