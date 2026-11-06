CREATE TYPE delivery_status AS ENUM ('pending', 'succeeded', 'dead');

CREATE TABLE producers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  api_key_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producer_id uuid NOT NULL REFERENCES producers (id) ON DELETE RESTRICT,
  type text NOT NULL,
  payload jsonb NOT NULL,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_producer_idempotency_key_unique UNIQUE (producer_id, idempotency_key)
);

CREATE INDEX events_producer_created_idx
  ON events (producer_id, created_at DESC);

CREATE TABLE outbox (
  id bigserial PRIMARY KEY,
  event_id uuid NOT NULL UNIQUE REFERENCES events (id) ON DELETE RESTRICT,
  sent_at timestamptz
);

CREATE INDEX outbox_unsent_idx ON outbox (id) WHERE sent_at IS NULL;

CREATE TABLE endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  producer_id uuid NOT NULL REFERENCES producers (id) ON DELETE RESTRICT,
  url text NOT NULL,
  event_types text[] NOT NULL,
  secret text NOT NULL,
  previous_secret text,
  active boolean NOT NULL DEFAULT true,
  api_version text NOT NULL DEFAULT '2026-11-01',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX endpoints_producer_idx ON endpoints (producer_id);

CREATE INDEX endpoints_event_types_gin_idx ON endpoints USING GIN (event_types);

CREATE TABLE deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE RESTRICT,
  endpoint_id uuid NOT NULL REFERENCES endpoints (id) ON DELETE RESTRICT,
  status delivery_status NOT NULL DEFAULT 'pending',
  attempt integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT deliveries_event_endpoint_unique UNIQUE (event_id, endpoint_id)
);

CREATE INDEX deliveries_endpoint_status_idx ON deliveries (endpoint_id, status);
CREATE INDEX deliveries_status_idx ON deliveries (status);

CREATE TABLE delivery_attempts (
  id bigserial PRIMARY KEY,
  delivery_id uuid NOT NULL REFERENCES deliveries (id) ON DELETE RESTRICT,
  number integer NOT NULL,
  status_code integer,
  latency_ms integer NOT NULL,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX delivery_attempts_delivery_idx ON delivery_attempts (delivery_id);
