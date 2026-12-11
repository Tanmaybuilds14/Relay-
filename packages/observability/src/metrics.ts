import {
  Counter,
  Gauge,
  Histogram,
  Registry,
  collectDefaultMetrics
} from "prom-client";

export const registry = new Registry();

collectDefaultMetrics({ register: registry });

// Deliberately unlabelled: the event type is caller-supplied, so a label would add a
// new time series for every value and never free it.
export const eventIngested = new Counter({
  name: "relay_events_ingested_total",
  help: "Events accepted by the ingestion API",
  registers: [registry],
});

export const ingestLatency = new Histogram<"route" | "status">({
  name: "relay_ingest_latency_seconds",
  help: "Ingest request latency in seconds",
  labelNames: ["route", "status"],
  buckets: [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
  registers: [registry],
});

export const outboxLag = new Gauge({
  name: "relay_outbox_lag_seconds",
  help: "Age in seconds of the oldest unsent outbox row",
  registers: [registry],
});

export const queueWaiting = new Gauge({
  name: "relay_queue_waiting",
  help: "Deliveries waiting in the BullMQ queue",
  registers: [registry],
});

export const queueActive = new Gauge({
  name: "relay_queue_active",
  help: "Deliveries currently being processed by workers",
  registers: [registry],
});

export const queueDelayed = new Gauge({
  name: "relay_queue_delayed",
  help: "Deliveries scheduled for retry",
  registers: [registry],
});


export const timeInQueue = new Histogram({
  name: "relay_time_in_queue_seconds",
  help: "Seconds between enqueue and the start of an attempt",
  buckets: [0.01, 0.05, 0.1, 0.5, 1, 5, 10, 30, 60, 300],
  registers: [registry],
});

export const deliveryAttempts = new Counter<"outcome" | "status_class">({
  name: "relay_delivery_attempts_total",
  help: "Delivery attempts by outcome",
  labelNames: ["outcome", "status_class"],
  registers: [registry],
});

export const deliveryLatency = new Histogram<"status_class">({
  name: "relay_delivery_latency_seconds",
  help: "Outbound webhook latency in seconds",
  labelNames: ["status_class"],
  buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [registry],
});

export const dlqSize = new Gauge({
  name: "relay_dlq_size",
  help: "Deliveries currently in the dead state",
  registers: [registry],
});

export const breakerOpen = new Gauge<"endpoint_id">({
  name: "relay_breaker_open",
  help: "1 when an endpoint circuit breaker is open",
  labelNames: ["endpoint_id"],
  registers: [registry],
});

export const stalledJobs = new Counter({
  name: "bullmq_stalled_total",
  help: "BullMQ jobs marked as stalled",
  registers: [registry],
});

export async function renderMetrics(): Promise<{
  body: string;
  contentType: string;
}> {
  return {
    body: await registry.metrics(),
    contentType: registry.contentType,
  };
}

