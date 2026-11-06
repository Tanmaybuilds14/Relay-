import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { query } from "@relay/db";
import { createApp } from "../app.js";
import { generateApiKey, hashApiKey } from "../lib/apiKeys.js";

export interface TestProducer {
  id: string;
  token: string;
}

export interface StartedApp {
  port: number;
  stop: () => Promise<void>;
}

export interface ApiResponse {
  status: number;
  json: unknown;
  headers: Headers;
}

export async function createTestProducer(
  name = `api-test-${randomUUID()}`,
): Promise<TestProducer> {
  const token = generateApiKey();
  const rows = await query<{ id: string }>(
    "INSERT INTO producers (name, api_key_hash) VALUES ($1, $2) RETURNING id",
    [name, hashApiKey(token)],
  );
  return { id: rows.rows[0].id, token };
}

export async function deleteTestProducer(id: string): Promise<void> {
  await query(
    "DELETE FROM delivery_attempts WHERE delivery_id IN (SELECT d.id FROM deliveries d JOIN events e ON e.id = d.event_id WHERE e.producer_id = $1)",
    [id],
  );
  await query(
    "DELETE FROM deliveries WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1)",
    [id],
  );
  await query(
    "DELETE FROM outbox WHERE event_id IN (SELECT id FROM events WHERE producer_id = $1)",
    [id],
  );
  await query("DELETE FROM producer_users WHERE producer_id = $1", [id]);
  await query("DELETE FROM events WHERE producer_id = $1", [id]);
  await query("DELETE FROM endpoints WHERE producer_id = $1", [id]);
  await query("DELETE FROM producers WHERE id = $1", [id]);
}

export async function startApp(): Promise<StartedApp> {
  const handle = createApp();
  const server = http.createServer(handle.app);
  server.listen(0);
  await once(server, "listening");
  const port = (server.address() as AddressInfo).port;
  return {
    port,
    stop: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          handle.close();
          resolve();
        });
      }),
  };
}

export async function request(
  port: number,
  token: string | null,
  path: string,
  init: RequestInit = {},
): Promise<ApiResponse> {
  const response = await fetch(`http://127.0.0.1:${port}/v1${path}`, {
    ...init,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, json, headers: response.headers };
}
