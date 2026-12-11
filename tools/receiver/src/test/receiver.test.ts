import { spawn, type ChildProcess } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import assert from "node:assert/strict";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RECEIVER_ENTRY = path.resolve(__dirname, "..", "index.js");

const VERIFY_PORT = 15013;
const FAILING_PORT = 15014;

const secret = `whsec_${randomUUID().replace(/-/g, "")}`;
const logFileVerified = path.join(os.tmpdir(), `receiver-e2e-signed-${randomUUID()}.jsonl`);
const logFailingFile = path.join(os.tmpdir(), `receiver-e2e-failing-${randomUUID()}.jsonl`);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sign(plaintextSecret: string, id: string, timestamp: string, body: string): string {
  const mac = createHmac("sha256", plaintextSecret)
    .update(`${id}.${timestamp}.${body}`, "utf8")
    .digest("base64");
  return `v1,${mac}`;
}

function spawnReceiver(port: number, extraEnv: Record<string, string>): ChildProcess {
  const child = spawn(process.execPath, [RECEIVER_ENTRY], {
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (chunk: Buffer) => {
    console.log(`[receiver:${port} out] ${String(chunk).trim()}`.slice(0, 300));
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    console.log(`[receiver:${port} ERR] ${String(chunk).trim()}`.slice(0, 300));
  });
  child.on("exit", (code, signal) => {
    console.log(`[receiver:${port} exit] code=${code} signal=${signal}`);
  });
  return child;
}

const verifyReceiver = spawnReceiver(VERIFY_PORT, {
  RECEIVER_PORT: String(VERIFY_PORT),
  RECEIVER_LOG_FILE: logFileVerified,
  FAIL_RATE: "0",
  RECEIVER_VERIFY_SECRETS: secret,
});

const failingReceiver = spawnReceiver(FAILING_PORT, {
  RECEIVER_PORT: String(FAILING_PORT),
  RECEIVER_LOG_FILE: logFailingFile,
  FAIL_RATE: "1",
});

let failingStdout = "";
failingReceiver.stdout?.on("data", (chunk: Buffer) => {
  failingStdout = `${failingStdout}${chunk.toString()}`.slice(-2000);
});

async function waitHttp(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (response.ok) return;
    } catch (error) {
      lastError = error;
    }
    await delay(200);
  }
  throw new Error(`timeout waiting for ${url}: ${String(lastError)}`);
}

async function post(
  port: number,
  body: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; json: { ok?: boolean; error?: string; verified?: boolean } | null }> {
  const response = await fetch(`http://127.0.0.1:${port}/hook`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });
  const json = (await response.json().catch(() => null)) as
    | { ok?: boolean; error?: string; verified?: boolean }
    | null;
  return { status: response.status, json };
}

interface SignedRequest {
  id: string;
  body: string;
  headers: Record<string, string>;
}

function signedRequest(eventId: string): SignedRequest {
  const body = JSON.stringify({ id: eventId, type: "test.ping", payload: { n: 1 } });
  const timestamp = String(Math.floor(Date.now() / 1000));
  return {
    id: eventId,
    body,
    headers: {
      "webhook-id": eventId,
      "webhook-timestamp": timestamp,
      "webhook-signature": sign(secret, eventId, timestamp, body),
    },
  };
}

after(async () => {
  verifyReceiver.kill("SIGTERM");
  failingReceiver.kill("SIGTERM");
  await delay(1000);
  verifyReceiver.kill("SIGKILL");
  failingReceiver.kill("SIGKILL");
  for (const file of [logFileVerified, logFailingFile]) {
    try {
      rmSync(file, { force: true });
    } catch {
      // best-effort cleanup
    }
  }
});

test("signed webhook is accepted, logged and verified", { timeout: 30_000 }, async () => {
  await waitHttp(`http://127.0.0.1:${VERIFY_PORT}/stats`, 20_000);
  waitHttp(`http://127.0.0.1:${FAILING_PORT}/stats`, 20_000).catch(() => undefined);

  const eventId = randomUUID();
  const request = signedRequest(eventId);
  const response = await post(VERIFY_PORT, request.body, request.headers);

  assert.equal(response.status, 200);
  assert.equal(response.json?.ok, true);
  assert.equal(response.json?.verified, true);

  const lines = readFileSync(logFileVerified, "utf8").split("\n").filter((line) => line.trim() !== "");
  assert.equal(lines.length, 1);
  const record = JSON.parse(lines[0]) as {
    webhookId: string;
    eventId?: string;
    eventType?: string;
    verified: boolean;
    signaturePresent: boolean;
  };
  assert.equal(record.webhookId, eventId);
  assert.equal(record.eventId, eventId);
  assert.equal(record.eventType, "test.ping");
  assert.equal(record.verified, true);
  assert.equal(record.signaturePresent, true);
});

test("tampered body, missing signature and stale timestamp are all rejected", { timeout: 30_000 }, async () => {
  const tamperedBase = signedRequest(randomUUID());
  const tamperedBody = '{"id":"tx","type":"test.ping","payload":{"n":2}}';
  const tampered = await post(VERIFY_PORT, tamperedBody, tamperedBase.headers);
  assert.equal(tampered.status, 401);

  const missing = await post(VERIFY_PORT, '{"id":"tx2"}');
  assert.equal(missing.status, 401);

  const futureTimestamp = String(Math.floor(Date.now() / 1000) + 600);
  const futureBody = '{"id":"tx3"}';
  const stale = await post(VERIFY_PORT, futureBody, {
    "webhook-id": "tx3",
    "webhook-timestamp": futureTimestamp,
    "webhook-signature": sign(secret, "tx3", futureTimestamp, futureBody),
  });
  assert.equal(stale.status, 401);

  const wrongMethod = await fetch(`http://127.0.0.1:${VERIFY_PORT}/hook`);
  assert.equal(wrongMethod.status, 405);
});

test("FAIL_RATE=1 receiver rejects every delivery without logging", { timeout: 30_000 }, async () => {
  await waitHttp(`http://127.0.0.1:${FAILING_PORT}/stats`, 20_000);

  for (let i = 0; i < 5; i += 1) {
    const eventId = randomUUID();
    const timedRequest = signedRequest(eventId);
    const response = await post(FAILING_PORT, timedRequest.body, timedRequest.headers);
    assert.equal(response.status, 500, `POST ${i} should be a simulated failure`);
  }

  const stats = await (await fetch(`http://127.0.0.1:${FAILING_PORT}/stats`)).json();
  assert.equal((stats as { lines: number }).lines, 0, "no webhook should be logged");
  assert.ok(
    ((stats as { simulatedFailures: number }).simulatedFailures ?? 0) >= 5,
    "simulated failure counter should count the deliveries",
  );

  let logText = "";
  try {
    logText = readFileSync(logFailingFile, "utf8");
  } catch {
    logText = "";
  }
  assert.equal(logText.trim(), "", "failing receiver must leave the log empty");
});
