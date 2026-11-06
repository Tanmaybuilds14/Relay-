-- Consistency checks for a Relay run. Every query should return zero rows.
--   psql "$DATABASE_URL" -f tools/verify-counts.sql
-- Add WHERE clauses for a single producer when checking a specific test run.

\echo 'events that were never fanned out to the outbox'
SELECT ev.id, ev.type, ev.created_at
  FROM events ev
  LEFT JOIN outbox o ON o.event_id = ev.id
 WHERE o.id IS NULL;

\echo 'outbox rows still unsent after one minute'
SELECT o.id, o.event_id, o.sent_at
  FROM outbox o
 WHERE o.sent_at IS NULL
   AND o.id IN (SELECT id FROM outbox)
   AND EXISTS (
     SELECT 1 FROM events ev WHERE ev.id = o.event_id AND ev.created_at < now() - interval '1 minute'
   );

\echo 'pending deliveries stale for more than 15 minutes'
SELECT d.id, d.event_id, d.endpoint_id, d.updated_at
  FROM deliveries d
 WHERE d.status = 'pending'
   AND d.updated_at < now() - interval '15 minutes';

\echo 'deliveries whose attempt counter exceeds the maximum attempts (8)'
SELECT d.id, d.attempt, COUNT(da.id) AS attempt_rows
  FROM deliveries d
  LEFT JOIN delivery_attempts da ON da.delivery_id = d.id
 GROUP BY d.id, d.attempt
HAVING d.attempt > 8 OR COUNT(da.id) > 8;

\echo 'succeeded deliveries with no 2xx attempt'
SELECT d.id
  FROM deliveries d
 WHERE d.status = 'succeeded'
   AND NOT EXISTS (
     SELECT 1 FROM delivery_attempts da
      WHERE da.delivery_id = d.id
        AND da.status_code BETWEEN 200 AND 299
   );

\echo 'dead deliveries without a terminal attempt'
SELECT d.id, d.attempt
  FROM deliveries d
 WHERE d.status = 'dead'
   AND NOT EXISTS (
     SELECT 1 FROM delivery_attempts da WHERE da.delivery_id = d.id
   );

\echo 'duplicate deliveries for the same event and endpoint'
SELECT event_id, endpoint_id, COUNT(*) AS rows
  FROM deliveries
 GROUP BY event_id, endpoint_id
HAVING COUNT(*) > 1;

\echo 'duplicate attempt numbers inside one delivery'
SELECT delivery_id, number, COUNT(*) AS rows
  FROM delivery_attempts
 GROUP BY delivery_id, number
HAVING COUNT(*) > 1;

\echo 'gaps in attempt numbering'
SELECT delivery_id, number
  FROM (
    SELECT delivery_id, number,
           LAG(number) OVER (PARTITION BY delivery_id ORDER BY number) AS previous
      FROM delivery_attempts
  ) numbered
 WHERE previous IS NOT NULL
   AND number <> previous + 1;
