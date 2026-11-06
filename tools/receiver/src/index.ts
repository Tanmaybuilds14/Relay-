import { createHmac, timingSafeEqual } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const PORT = envNumber("RECEIVER_PORT", 4000);
const FAIL_RATE = clamp01(envNumber("FAIL_RATE", 0));
const LATENCY_MS = Math.max(0, envNumber("LATENCY_MS", 0));
const LOG_FILE = resolve(
  process.env.RECEIVER_LOG_FILE ?? "tools/receiver/data/received.jsonl",
);
const VERIFY_SECRETS = (process.env.RECEIVER_VERIFY_SECRETS ?? "")
  .split(",")
  .map((value) => value.trim())
  .filter(Boolean);
const TOLERANCE_SECONDS = envNumber("RECEIVER_TOLERANCE_SECONDS", 300);
const MAX_BODY_BYTES = envNumber("RECEIVER_MAX_BODY_BYTES", 1024 * 1024);

interface ReceivedRecord {
  receivedAt: string;
  webhookId: string;
  webhookTimestamp: string;
  eventId?: string;
  eventType?: string;
  signaturePresent: boolean;
  verified: boolean;
  bodyBytes: number;
}

function envNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface SignatureResult {
  verified: boolean;
  reason?: string;
}

function verifySignature(
  rawBody: Buffer,
  headers: IncomingMessage["headers"],
): SignatureResult {
  if (VERIFY_SECRETS.length === 0) {
    return { verified: false };
  }

  const webhookId = headers["webhook-id"];
  const webhookTimestamp = headers["webhook-timestamp"];
  const signatureHeader = headers["webhook-signature"];

  if (
    typeof webhookId !== "string" ||
    typeof webhookTimestamp !== "string" ||
    typeof signatureHeader !== "string"
  ) {
    return { verified: false, reason: "missing webhook headers" };
  }

  const timestamp = Number(webhookTimestamp);
  if (!Number.isFinite(timestamp)) {
    return { verified: false, reason: "invalid webhook-timestamp" };
  }
  const ageSeconds = Math.abs(Date.now() / 1000 - timestamp);
  if (ageSeconds > TOLERANCE_SECONDS) {
    return { verified: false, reason: "webhook-timestamp outside tolerance" };
  }

  const provided = signatureHeader
    .split(/\s+/)
    .map((part) => part.replace(/^v1,/i, "").trim())
    .filter(Boolean);

  const signingContent = `${webhookId}.${webhookTimestamp}.${rawBody.toString("utf8")}`;

  for (const secret of VERIFY_SECRETS) {
    const expected = createHmac("sha256", secret).update(signingContent, "utf8").digest();
    for (const candidate of provided) {
      const candidateBytes = Buffer.from(candidate, "base64");
      if (candidateBytes.length === expected.length && timingSafeEqual(candidateBytes, expected)) {
        return { verified: true };
      }
    }
  }

  return { verified: false, reason: "signature mismatch" };
}

function shouldSimulateFailure(): boolean {
  return FAIL_RATE > 0 && Math.random() < FAIL_RATE;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json" });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve_, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve_(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function appendRecord(record: ReceivedRecord): Promise<void> {
  await appendFile(LOG_FILE, `${JSON.stringify(record)}\n`, "utf8");
}

async function summarizeLog(): Promise<{
  lines: number;
  uniqueWebhookIds: number;
  duplicateDeliveries: number;
  uniqueEventIds: number;
}> {
  let text = "";
  try {
    text = await readFile(LOG_FILE, "utf8");
  } catch {
    return { lines: 0, uniqueWebhookIds: 0, duplicateDeliveries: 0, uniqueEventIds: 0 };
  }

  const webhookIds = new Set<string>();
  const eventIds = new Set<string>();
  const events = new Map<string, number>();
  let lines = 0;

  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    lines += 1;
    try {
      const record = JSON.parse(line) as ReceivedRecord;
      if (record.webhookId) {
        webhookIds.add(record.webhookId);
      }
      if (record.eventId) {
        const count = events.get(record.eventId) ?? 0;
        events.set(record.eventId, count + 1);
        eventIds.add(record.eventId);
      }
    } catch {
      continue;
    }
  }

  let duplicateDeliveries = 0;
  for (const count of events.values()) {
    if (count > 1) {
      duplicateDeliveries += count - 1;
    }
  }

  return {
    lines,
    uniqueWebhookIds: webhookIds.size,
    duplicateDeliveries,
    uniqueEventIds: eventIds.size,
  };
}

interface ServerState {
  simulatedFailures: number;
  accepted: number;
  rejected: number;
  lastAcceptedAt: string | null;
}

function createReceiverApp(state: ServerState): { server: ReturnType<typeof createServer> } {
  const server = createServer(async (req, res) => {
    try {
      if (req.method === "GET" && (req.url === "/stats" || req.url === "/stats/")) {
        const summary = await summarizeLog();
        sendJson(res, 200, { ...state, ...summary, config: { failRate: FAIL_RATE, latencyMs: LATENCY_MS, logFile: LOG_FILE } });
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, { error: "method not allowed" });
        return;
      }

      let body: Buffer;
      try {
        const read = await readBody(req);
        if (read === null) {
          sendJson(res, 400, { error: "empty body" });
          return;
        }
        body = read;
      } catch {
        state.rejected += 1;
        sendJson(res, 413, { error: "request body too large" });
        return;
      }

      if (shouldSimulateFailure()) {
        state.simulatedFailures += 1;
        sendJson(res, 500, { error: "simulated receiver failure" });
        return;
      }

      const signature = verifySignature(body, req.headers);
      if (VERIFY_SECRETS.length > 0 && !signature.verified) {
        state.rejected += 1;
        sendJson(res, 401, { error: signature.reason ?? "signature rejected" });
        return;
      }

      const record: ReceivedRecord = {
        receivedAt: new Date().toISOString(),
        webhookId:
          typeof req.headers["webhook-id"] === "string"
            ? req.headers["webhook-id"]
            : "",
        webhookTimestamp:
          typeof req.headers["webhook-timestamp"] === "string"
            ? req.headers["webhook-timestamp"]
            : "",
        signaturePresent: signature.verified || typeof req.headers["webhook-signature"] === "string",
        verified: signature.verified,
        bodyBytes: body.length,
      };

      try {
        const parsed = JSON.parse(body.toString("utf8").trim()) as
          | { id?: unknown; type?: unknown }
          | null;
        if (parsed && typeof parsed === "object") {
          if (typeof parsed.id === "string") {
            record.eventId = parsed.id;
          }
          if (typeof parsed.type === "string") {
            record.eventType = parsed.type;
          }
        }
      } catch {
        // not JSON: still record delivery
      }

      await appendRecord(record);
      state.accepted += 1;
      state.lastAcceptedAt = record.receivedAt;

      if (LATENCY_MS > 0) {
        await sleep(LATENCY_MS);
      }

      sendJson(res, 200, { ok: true, webhookId: record.webhookId, verified: record.verified });
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : "receiver error",
      });
    }
  });

  return { server };
}

async function main(): Promise<void> {
  await mkdir(dirname(LOG_FILE), { recursive: true });

  const state: ServerState = {
    simulatedFailures: 0,
    accepted: 0,
    rejected: 0,
    lastAcceptedAt: null,
  };

  const { server } = createReceiverApp(state);

  server.listen(PORT, "127.0.0.1");
  await new Promise<void>((resolveEvent) => {
    server.once("listening", () => resolveEvent());
  });

  console.log(
    JSON.stringify({
      msg: "receiver listening",
      port: PORT,
      failRate: FAIL_RATE,
      latencyMs: LATENCY_MS,
      logFile: LOG_FILE,
      signatureValidation: VERIFY_SECRETS.length > 0 ? "enabled" : "disabled",
    }),
  );

  const shutdown = (): void => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((error) => {
  console.error("receiver failed to start:", error instanceof Error ? error.message : error);
  process.exit(1);
});
