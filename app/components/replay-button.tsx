"use client";

import { useActionState } from "react";
import {
  replayDeliveryAction,
  type ReplayState,
} from "@/app/deliveries/[id]/actions";

const initialState: ReplayState = { ok: false, message: null };

export function ReplayButton({ deliveryId }: { deliveryId: string }) {
  const [state, formAction, pending] = useActionState(
    replayDeliveryAction,
    initialState,
  );

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="deliveryId" value={deliveryId} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg border border-brand/40 bg-brand/10 px-4 py-2 text-sm font-medium text-brand transition-colors hover:bg-brand/20 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Queueing replay…" : "Replay delivery"}
      </button>
      {state.message ? (
        <span
          className={`text-xs ${
            state.ok ? "text-emerald-300" : "text-rose-300"
          }`}
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
