-- Dashboard users. A Firebase uid maps to exactly one producer, and the producer's
-- API key is stored encrypted (AES-256-GCM, same key as endpoint secrets) because it
-- is generated at link time and only ever decrypted inside the dashboard's server.
CREATE TABLE producer_users (
  firebase_uid text PRIMARY KEY,
  producer_id uuid NOT NULL REFERENCES producers (id) ON DELETE CASCADE,
  api_key_encrypted text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX producer_users_producer_id_idx ON producer_users (producer_id);
