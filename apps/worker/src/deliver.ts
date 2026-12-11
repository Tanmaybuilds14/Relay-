import http from "node:http";
import https from "node:https";
import { breaker } from "./circuitBreaker.js";
import {
  SsrfError,
  createSafeLookup,
  decryptSecret,
  parseTarget,
  type SafeLookup,
} from "@relay/security";
import { env } from "@relay/config";
import { query } from "@relay/db";
import {
  createLogger,
  deliveryAttempts,
  deliveryLatency,
  timeInQueue,
} from "@relay/observability";
import type { Job } from "bullmq";
import type { DeliveryJobData } from "@relay/queue";
import { webhookSignatures } from "./sign.js";

const logger = createLogger("worker.deliver");

const RESPONSE_BODY_LIMIT_BYTES = 64 * 1024;
const CONTENTION_DELAY_MS = 250;
const PROBE_GUARD_SLACK_MS = 250;
const MAX_ERROR_TEXT = 500;

interface DeliveryRow {
  delivery_id: string;
  status: string;
  attempt: number;
  event_id: string;
  event_type: string;
  event_payload: unknown;
  event_created_at: Date;
  endpoint_id: string;
  url: string;
  secret: string;
  previous_secret: string | null;
  active: boolean;
  api_version: string;
  version: string;
}

interface AttemptOutcome {
  statusCode: number | null;
  latencyMs: number;
  errorMessage: string | null;
}

function statusClass(statusCode: number | null): "2xx" | "3xx" | "4xx" | "5xx" | "error" {
  if (statusCode === null) {
    return "error";
  }
  const group = Math.floor(statusCode / 100);
  if (group === 2) {
    return "2xx";
  }
  if (group === 3) {
    return "3xx";
  }
  if (group === 4) {
    return "4xx";
  }
  if (group === 5) {
    return "5xx";
  }
  return "error";
}

function isRetryableStatus(statusCode: number): boolean {
  return statusCode === 408 || statusCode === 429 || (statusCode >= 500 && statusCode <= 599);
}

function truncateError(message: string): string {
  return message.length > MAX_ERROR_TEXT ? `${message.slice(0, MAX_ERROR_TEXT - 1)}…` : message;
}

async function loadDelivery(deliveryId: string): Promise<DeliveryRow | undefined> {
  const rows = await query<DeliveryRow>(
         `SELECT d.id AS delivery_id, d.status::text AS status, d.attempt, d.xmin::text AS version,
            ev.id AS event_id, ev.type AS event_type, ev.payload AS event_payload, ev.created_at AS event_created_at,
            ep.id AS endpoint_id, ep.url, ep.secret, ep.previous_secret, ep.active, ep.api_version
       FROM deliveries d
       JOIN events ev ON ev.id = d.event_id
       JOIN endpoints ep ON ep.id = d.endpoint_id
      WHERE d.id = $1`,
    [deliveryId],
  );
  return rows.rows[0];
}

/**
 * Claims the delivery for this attempt. Two jobs for one delivery (a delayed retry
 * plus a sweep, or a stalled job picked up again) would otherwise POST the webhook
 * twice; only the writer whose version still matches proceeds.
 *
 * `xmin` is the row's version and changes on every update. A timestamp cannot do
 * this job: Postgres keeps microseconds, a JavaScript Date keeps milliseconds, so
 * the value read back would never match the stored one.
 */
async function claimDelivery(row: DeliveryRow): Promise<boolean> {
  const claimed = await query(
    "UPDATE deliveries SET updated_at = now() WHERE id = $1 AND status = 'pending' AND xmin::text = $2",
    [row.delivery_id, row.version],
  );
  return (claimed.rowCount ?? 0) > 0;
}

function renderPayload(row: DeliveryRow): string {
  return JSON.stringify({
    id: row.event_id,
    type: row.event_type,
    payload: row.event_payload,
    createdAt: row.event_created_at.toISOString(),
    apiVersion: row.api_version,
  });
}

interface RequestResult {
  statusCode: number | null;
  elapsedMs: number;
  errorMessage: string | null;
}

async function attemptRequest(
  targetUrl: URL,
  body: string,
  headers: Record<string, string>,
  lookup: SafeLookup,
): Promise<RequestResult> {
  const isHttps = targetUrl.protocol === "https:";
  const requestFn = (isHttps ? https.request : http.request) as typeof http.request;
  const agent = (isHttps
    ? new https.Agent({ lookup, maxSockets: 1 })
    : new http.Agent({ lookup, maxSockets: 1 })) as http.Agent;

  return new Promise<RequestResult>((resolveResult) => {
    const startedAt = process.hrtime.bigint();

    const finish = (statusCode: number | null, errorMessage: string | null) => {
      const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      agent.destroy();
      resolveResult({ statusCode, elapsedMs: Math.round(elapsedMs), errorMessage });
    };

    let statusCode: number | null = null;
    let settled = false;
    let bodyBytes = 0;

    const request = requestFn(
      targetUrl,
      {
        method: "POST",
        headers: { ...headers, "content-length": String(Buffer.byteLength(body, "utf8")) },
        agent,
        timeout: env.DELIVERY_TIMEOUT_MS,
      },
      (response) => {
        statusCode = response.statusCode ?? 0;
        response.on("data", (chunk: Buffer) => {
          bodyBytes += chunk.length;
          if (bodyBytes > RESPONSE_BODY_LIMIT_BYTES) {
            response.destroy();
          }
        });
        response.on("end", () => {
          if (!settled) {
            settled = true;
            finish(statusCode, null);
          }
        });
        response.on("error", (error) => {
          if (!settled) {
            settled = true;
            finish(statusCode, error instanceof Error ? error.message : String(error));
          }
        });
        response.on("close", () => {
          if (!settled) {
            settled = true;
            finish(statusCode, bodyBytes > RESPONSE_BODY_LIMIT_BYTES ? "response body exceeded 64KB limit" : null);
          }
        });
      },
    );

    request.setTimeout(env.DELIVERY_TIMEOUT_MS, () => {
      request.destroy(new Error(`delivery response timed out after ${env.DELIVERY_TIMEOUT_MS}ms`));
    });
    request.on("error", (error) => {
      if (!settled) {
        settled = true;
        finish(null, error instanceof Error ? error.message : String(error));
      }
    });
    request.write(body, "utf8");
    request.end();
  });
}

type DeliveryDecision =
  | { action: "succeeded"; attemptNumber: number }
  | { action: "dead"; attemptNumber: number }
  | { action: "retry"; attemptNumber: number };

async function recordAndClassify(
  row: DeliveryRow,
  outcome: AttemptOutcome,
): Promise<DeliveryDecision> {
  const attemptNumber = row.attempt + 1;
  const code = outcome.statusCode;
  const klass = statusClass(code);

  // `number` stays monotonic per delivery: a replay resets deliveries.attempt but must not
  // reuse an attempt number, otherwise attempt history is no longer orderable by number.
  await query(
    `INSERT INTO delivery_attempts (delivery_id, number, status_code, latency_ms, error)
     VALUES ($1, COALESCE((SELECT MAX(number) FROM delivery_attempts WHERE delivery_id = $1), 0) + 1, $2, $3, $4)`,
    [row.delivery_id, code, outcome.latencyMs, outcome.errorMessage],
  );

  deliveryLatency.observe({ status_class: klass }, outcome.latencyMs / 1000);

  if (code !== null && code >= 200 && code < 300) {
    await query(
      "UPDATE deliveries SET status = 'succeeded', attempt = $2, updated_at = now() WHERE id = $1",
      [row.delivery_id, attemptNumber],
    );
    await breaker.recordSuccess(row.endpoint_id);
    deliveryAttempts.inc({ outcome: "success", status_class: klass });
    return { action: "succeeded", attemptNumber };
  }

  const retryable =
    code === null || (code !== null && isRetryableStatus(code));

  if (retryable) {
    if (attemptNumber < env.MAX_ATTEMPTS) {
      await query(
        "UPDATE deliveries SET attempt = $2, updated_at = now() WHERE id = $1",
        [row.delivery_id, attemptNumber],
      );
      await breaker.recordFailure(row.endpoint_id);
      deliveryAttempts.inc({ outcome: "retry", status_class: klass });
      return { action: "retry", attemptNumber };
    }

    await breaker.recordFailure(row.endpoint_id);
    await query(
      "UPDATE deliveries SET status = 'dead', attempt = $2, updated_at = now() WHERE id = $1",
      [row.delivery_id, attemptNumber],
    );
    deliveryAttempts.inc({ outcome: "dead", status_class: klass });
    logger.warn(
      { deliveryId: row.delivery_id, endpointId: row.endpoint_id, attemptNumber },
      "delivery exhausted attempts, moved to DLQ",
    );
    return { action: "dead", attemptNumber };
  }

  await query(
    "UPDATE deliveries SET status = 'dead', attempt = $2, updated_at = now() WHERE id = $1",
    [row.delivery_id, attemptNumber],
  );
  deliveryAttempts.inc({ outcome: "dead", status_class: klass });
  return { action: "dead", attemptNumber };
}

async function markDeadForSetupError(
  row: DeliveryRow,
  errorMessage: string,
  breakerHeld: boolean,
): Promise<void> {
  const attemptNumber = row.attempt + 1;
  await query(
    `INSERT INTO delivery_attempts (delivery_id, number, status_code, latency_ms, error)
     VALUES ($1, COALESCE((SELECT MAX(number) FROM delivery_attempts WHERE delivery_id = $1), 0) + 1, $2, $3, $4)`,
    [row.delivery_id, null, 0, truncateError(errorMessage)],
  );
  await query(
    "UPDATE deliveries SET status = 'dead', attempt = $2, updated_at = now() WHERE id = $1",
    [row.delivery_id, attemptNumber],
  );
  deliveryAttempts.inc({ outcome: "dead", status_class: "error" });
  logger.error(
    { deliveryId: row.delivery_id, endpointId: row.endpoint_id, error: errorMessage },
    "delivery marked dead: setup error",
  );
  if (breakerHeld) {
    await breaker.clearProbe(row.endpoint_id);
  }
}

async function delayJob(
  job: Job<DeliveryJobData>,
  token: string,
  delayMs: number,
): Promise<void> {
  await job.moveToDelayed(Date.now() + delayMs, token);
}

export async function deliverOnce(job: Job<DeliveryJobData>, token: string | undefined): Promise<void> {
  const deliveryId = job.data.deliveryId;

  if (job.timestamp > 0) {
    timeInQueue.observe((Date.now() - job.timestamp) / 1000);
  }

  const row = await loadDelivery(deliveryId);
  if (!row) {
    logger.warn({ deliveryId }, "delivery row missing for job");
    return;
  }

  if (row.status !== "pending") {
    logger.info({ deliveryId, status: row.status }, "skipping resolved delivery");
    return;
  }

  if (!(await claimDelivery(row))) {
    logger.info({ deliveryId }, "another job claimed this delivery; skipping");
    return;
  }

  if (!row.active) {
    await markDeadForSetupError(row, `endpoint ${row.endpoint_id} is inactive`, false);
    return;
  }

  let targetUrl: URL;
  try {
    targetUrl = parseTarget(row.url);
  } catch (error) {
    const message = error instanceof SsrfError ? error.message : "invalid endpoint url";
    await markDeadForSetupError(row, `ssrf guard: ${message}`, false);
    return;
  }

  let secret: string;
  try {
    secret = decryptSecret(row.secret);
  } catch (error) {
    await markDeadForSetupError(
      row,
      error instanceof Error ? error.message : "failed to decrypt secret",
      false,
    );
    return;
  }
  let previousSecret: string | undefined;
  if (row.previous_secret) {
    try {
      previousSecret = decryptSecret(row.previous_secret);
    } catch {
      previousSecret = undefined;
    }
  }

  const breakerState = await breaker.openState(row.endpoint_id);
  let probeHeld = false;
  if (breakerState.open) {
    const guardMs = env.DELIVERY_TIMEOUT_MS + PROBE_GUARD_SLACK_MS;
    if (token && (await breaker.tryProbe(row.endpoint_id, guardMs))) {
      probeHeld = true;
    } else {
      const delay = Math.max(breakerState.remainingMs, 100) + PROBE_GUARD_SLACK_MS;
      if (token) {
        await delayJob(job, token, delay);
        return;
      }
      logger.warn({ deliveryId }, "no worker token; leaving job for BullMQ retry");
      return;
    }
  } else {
    if (token) {
      await breaker.clearProbe(row.endpoint_id);
    }
  }

  const acquired = await breaker.acquireSlot(row.endpoint_id);
  if (!acquired) {
    if (token) {
      await delayJob(job, token, CONTENTION_DELAY_MS + Math.floor(Math.random() * 500));
      return;
    }
    logger.warn({ deliveryId }, "no worker token during contention; leaving job for BullMQ retry");
    return;
  }

  try {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = renderPayload(row);
    const lookup = createSafeLookup();
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "webhook-id": row.event_id,
      "webhook-timestamp": timestamp,
      "webhook-signature": webhookSignatures(secret, previousSecret, row.event_id, timestamp, body),
      "user-agent": "Relay/1.0",
    };

    let result: RequestResult;
    try {
      result = await attemptRequest(targetUrl, body, headers, lookup);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = { statusCode: null, elapsedMs: 0, errorMessage: truncateError(message) };
    }

    const decision = await recordAndClassify(row, {
      statusCode: result.statusCode,
      latencyMs: result.elapsedMs,
      errorMessage: result.errorMessage,
    });

    if (decision.action === "retry") {
      throw new Error(
        `attempt ${decision.attemptNumber}: ${result.statusCode ?? "network error"}${
          result.errorMessage ? `: ${result.errorMessage}` : ""
        }`,
      );
    }
  } finally {
    await breaker.releaseSlot(row.endpoint_id);
    if (probeHeld) {
      await breaker.clearProbe(row.endpoint_id);
    }
  }
}
