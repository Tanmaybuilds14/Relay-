"use server";

import { revalidatePath } from "next/cache";
import { getAuthState } from "@/lib/auth";
import {
  ApiError,
  createEndpoint,
  replayDeadDeliveries,
  replayDelivery,
  rotateEndpointSecret,
  updateEndpoint,
} from "@/lib/api";
import { renameProducer, rotateApiKeyForWorkspace } from "@/lib/workspace";
import type { ActionState } from "@/lib/action-state";

function failure(error: unknown): ActionState {
  return {
    ok: false,
    message:
      error instanceof ApiError || error instanceof Error
        ? error.message
        : "Something went wrong.",
  };
}

async function readyApiKey(): Promise<string> {
  const auth = await getAuthState();
  if (auth.kind !== "ready") {
    throw new Error("Sign in again to continue.");
  }
  return auth.apiKey;
}

function parseEventTypes(raw: FormDataEntryValue | null): string[] {
  return String(raw ?? "")
    .split(/[,\n]/)
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, 100);
}

export async function createEndpointAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const url = String(formData.get("url") ?? "").trim();
  if (!url) {
    return { ok: false, message: "A destination URL is required." };
  }

  const eventTypes = parseEventTypes(formData.get("eventTypes"));
  if (eventTypes.length === 0) {
    return { ok: false, message: "Add at least one event type." };
  }

  try {
    const { endpoint, secret } = await createEndpoint(await readyApiKey(), {
      url,
      eventTypes,
    });
    revalidatePath("/dashboard/endpoints");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: `${endpoint.url} is subscribed and active.`,
      secret,
      endpointId: endpoint.id,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function setEndpointActiveAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("endpointId") ?? "");
  const active = formData.get("active") === "true";
  try {
    await updateEndpoint(await readyApiKey(), id, { active });
    revalidatePath("/dashboard/endpoints");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: active ? "Endpoint resumed." : "Endpoint paused.",
    };
  } catch (error) {
    return failure(error);
  }
}

export async function rotateEndpointSecretAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("endpointId") ?? "");
  try {
    const { secret } = await rotateEndpointSecret(await readyApiKey(), id);
    revalidatePath("/dashboard/endpoints");
    return {
      ok: true,
      message:
        "Signing secret rotated. The previous secret keeps verifying for the overlap window.",
      secret,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function replayDeadAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("endpointId") ?? "");
  try {
    const { replayed } = await replayDeadDeliveries(await readyApiKey(), id);
    revalidatePath("/dashboard/endpoints");
    revalidatePath("/dashboard/deliveries");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message:
        replayed === 0
          ? "No dead deliveries for this endpoint."
          : `Requeued ${replayed} dead deliver${replayed === 1 ? "y" : "ies"}.`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function replayDeliveryAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("deliveryId") ?? "");
  try {
    const result = await replayDelivery(await readyApiKey(), id);
    revalidatePath(`/dashboard/deliveries/${id}`);
    revalidatePath("/dashboard/deliveries");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: `Delivery requeued (${result.status}).`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function rotateApiKeyAction(
  _previous: ActionState,
): Promise<ActionState> {
  try {
    const { apiKey } = await rotateApiKeyForWorkspace();
    revalidatePath("/dashboard/settings");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: "API key rotated. The previous key no longer authenticates.",
      secret: apiKey,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function toggleEndpointAction(
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("endpointId") ?? "");
  const active = formData.get("active") === "true";
  try {
    await updateEndpoint(await readyApiKey(), id, { active });
    revalidatePath("/dashboard/endpoints");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message: active ? "Endpoint resumed." : "Endpoint paused.",
    };
  } catch (error) {
    return failure(error);
  }
}

export async function replayDeadEndpointAction(
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("endpointId") ?? "");
  try {
    const { replayed } = await replayDeadDeliveries(await readyApiKey(), id);
    revalidatePath("/dashboard/endpoints");
    revalidatePath("/dashboard/deliveries");
    revalidatePath("/dashboard");
    return {
      ok: true,
      message:
        replayed === 0
          ? "No dead deliveries for this endpoint."
          : `Requeued ${replayed} dead deliver${replayed === 1 ? "y" : "ies"}.`,
    };
  } catch (error) {
    return failure(error);
  }
}

export async function updateProfileAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2 || name.length > 80) {
    return { ok: false, message: "Workspace name must be 2–80 characters." };
  }
  try {
    await renameProducer(name);
    revalidatePath("/dashboard/profile");
    revalidatePath("/dashboard");
    return { ok: true, message: "Profile updated." };
  } catch (error) {
    return failure(error);
  }
}
