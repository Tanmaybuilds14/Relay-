"use client";

import { useActionState } from "react";
import { AlertCircle, Check, Loader2, RotateCcw } from "lucide-react";
import { replayDeliveryAction } from "@/app/dashboard/actions";
import { initialActionState } from "@/lib/action-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export function ReplayDeliveryButton({ deliveryId }: { deliveryId: string }) {
  const [state, action, pending] = useActionState(
    replayDeliveryAction,
    initialActionState,
  );

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="deliveryId" value={deliveryId} />
      <Button type="submit" size="sm" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="size-3.5 animate-spin" />
            Queueing replay…
          </>
        ) : (
          <>
            <RotateCcw className="size-3.5" />
            Replay delivery
          </>
        )}
      </Button>
      {state.message ? (
        <Alert variant={state.ok ? "success" : "destructive"}>
          {state.ok ? <Check /> : <AlertCircle />}
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}
