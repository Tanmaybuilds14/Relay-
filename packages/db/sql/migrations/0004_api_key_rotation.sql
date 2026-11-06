-- Rotation is dashboard-driven. The timestamp lets the console show key age and
-- warn before an operator invalidates an integration that still uses the old key.
ALTER TABLE producers
  ADD COLUMN IF NOT EXISTS api_key_rotated_at timestamptz;
