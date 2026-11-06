const API_BASE = (
  process.env.RELAY_API_URL ?? "http://127.0.0.1:3000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface Endpoint {
  id: string;
  url: string;
  eventTypes: string[];
  active: boolean;
  apiVersion: string;
  createdAt: string;
}

export type DeliveryStatus = "pending" | "succeeded" | "dead";

export interface Delivery {
  id: string;
  eventId: string;
  endpointId: string;
  endpointUrl: string;
  eventType: string;
  status: DeliveryStatus;
  attempt: number;
  updatedAt: string;
}

export interface DeliveryAttempt {
  number: number;
  statusCode: number | null;
  latencyMs: number;
  error: string | null;
  createdAt: string;
}

export interface DeliveryDetail {
  delivery: Delivery;
  event: {
    id: string;
    type: string;
    payload: unknown;
    createdAt: string;
  };
  attempts: DeliveryAttempt[];
}

export interface DeliveryListParams {
  status?: DeliveryStatus;
  endpointId?: string;
  eventId?: string;
  limit?: number;
}

function requireApiKey(apiKey: string): string {
  if (!apiKey) {
    throw new ApiError(
      0,
      "No producer API key is available for this dashboard session.",
    );
  }
  return apiKey;
}

async function apiFetch<T>(
  apiKey: string,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const key = requireApiKey(apiKey);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}/v1${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${key}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
      cache: "no-store",
    });
  } catch (error) {
    throw new ApiError(
      0,
      `Relay API is unreachable at ${API_BASE}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  const text = await response.text();
  let body: unknown = null;
  try {
    body = text.length > 0 ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!response.ok) {
    const message =
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof (body as { error: unknown }).error === "string"
        ? (body as { error: string }).error
        : `Relay API responded with ${response.status}`;
    throw new ApiError(response.status, message);
  }

  return body as T;
}

export async function listEndpoints(apiKey: string): Promise<Endpoint[]> {
  const body = await apiFetch<{ endpoints: Endpoint[] }>(apiKey, "/endpoints");
  return body.endpoints;
}

export async function listDeliveries(
  apiKey: string,
  params: DeliveryListParams = {},
): Promise<Delivery[]> {
  const query = new URLSearchParams();
  if (params.status) query.set("status", params.status);
  if (params.endpointId) query.set("endpointId", params.endpointId);
  if (params.eventId) query.set("eventId", params.eventId);
  if (params.limit) query.set("limit", String(params.limit));

  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  const body = await apiFetch<{ deliveries: Delivery[] }>(
    apiKey,
    `/deliveries${suffix}`,
  );
  return body.deliveries;
}

export async function getDelivery(
  apiKey: string,
  id: string,
): Promise<DeliveryDetail> {
  return apiFetch<DeliveryDetail>(
    apiKey,
    `/deliveries/${encodeURIComponent(id)}`,
  );
}

export async function replayDelivery(
  apiKey: string,
  id: string,
): Promise<{ id: string; status: string }> {
  return apiFetch<{ id: string; status: string }>(
    apiKey,
    `/deliveries/${encodeURIComponent(id)}/replay`,
    { method: "POST" },
  );
}
