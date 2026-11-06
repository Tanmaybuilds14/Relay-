"use server";

import { refresh } from "next/cache";
import { ApiError, replayDelivery } from "@/lib/api";
import { getAuthState } from "@/lib/auth";

export interface ReplayState {
  ok: boolean;
  message: string | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function replayDeliveryAction(
  _previous: ReplayState,
  formData: FormData,
): Promise<ReplayState> {
  const id = String(formData.get("deliveryId") ?? "");

  if (!UUID_PATTERN.test(id)) {
    return { ok: false, message: "Invalid delivery id." };
  }
  const auth = await getAuthState();
  if (auth.kind !== "ready") {
    return { ok: false, message: "Dashboard auth is not configured." };
  }

  try {
    await replayDelivery(auth.apiKey, id);
    refresh();
    return { ok: true, message: "Replay queued." };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof ApiError ? error.message : "Replay request failed.",
    };
  }
}
