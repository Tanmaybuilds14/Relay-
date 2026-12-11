"use client";

import { useActionState, useState, useTransition } from "react";
import {
  AlertCircle,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import {
  replayDeadEndpointAction,
  rotateEndpointSecretAction,
  toggleEndpointAction,
} from "@/app/dashboard/actions";
import { initialActionState } from "@/lib/action-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CopyButton } from "./copy-button";

export function EndpointActions({
  endpointId,
  active,
}: {
  endpointId: string;
  active: boolean;
}) {
  const [rotateOpen, setRotateOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      const data = new FormData();
      data.set("endpointId", endpointId);
      data.set("active", String(!active));
      const result = await toggleEndpointAction(data);
      if (result.ok) {
        toast.success(result.message ?? "Endpoint updated.");
      } else {
        toast.error(result.message ?? "Could not update the endpoint.");
      }
    });
  }

  function replayDead() {
    startTransition(async () => {
      const data = new FormData();
      data.set("endpointId", endpointId);
      const result = await replayDeadEndpointAction(data);
      if (result.ok) {
        toast.success(result.message ?? "Dead deliveries requeued.");
      } else {
        toast.error(result.message ?? "Replay failed.");
      }
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Endpoint actions">
            {pending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <MoreHorizontal className="size-4" />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel>Endpoint</DropdownMenuLabel>
          <DropdownMenuItem onSelect={toggle} disabled={pending}>
            {active ? <Pause /> : <Play />}
            {active ? "Pause deliveries" : "Resume deliveries"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={replayDead} disabled={pending}>
            <RotateCcw />
            Replay dead deliveries
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault();
              setRotateOpen(true);
            }}
          >
            <KeyRound />
            Rotate signing secret
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={rotateOpen} onOpenChange={setRotateOpen}>
        <DialogContent>
          {rotateOpen ? (
            <RotateSecretForm
              endpointId={endpointId}
              onDone={() => setRotateOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RotateSecretForm({
  endpointId,
  onDone,
}: {
  endpointId: string;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(
    rotateEndpointSecretAction,
    initialActionState,
  );

  if (state.ok && state.secret) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>New signing secret</DialogTitle>
          <DialogDescription>
            The previous secret remains valid for the overlap window while your
            receiver rolls over.
          </DialogDescription>
        </DialogHeader>
        <Alert variant="warning">
          <ShieldCheck />
          <AlertDescription>
            This value is shown once. Update the receiver before the overlap
            expires.
          </AlertDescription>
        </Alert>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5">
          <code className="truncate font-mono text-[11px]">{state.secret}</code>
          <CopyButton value={state.secret} variant="outline" />
        </div>
        <div className="flex justify-end">
          <Button size="sm" onClick={onDone}>
            Done
          </Button>
        </div>
      </>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="endpointId" value={endpointId} />
      <DialogHeader>
        <DialogTitle>Rotate signing secret?</DialogTitle>
        <DialogDescription>
          Every new delivery is signed with the new secret. Keep the old one
          verifiable until your receiver has both.
        </DialogDescription>
      </DialogHeader>

      {state.message && !state.ok ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              Rotating…
            </>
          ) : (
            "Rotate secret"
          )}
        </Button>
      </div>
    </form>
  );
}
