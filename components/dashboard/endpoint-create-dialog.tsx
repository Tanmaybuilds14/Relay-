"use client";

import { useActionState, useState } from "react";
import { AlertCircle, Check, Loader2, Plus, ShieldCheck } from "lucide-react";
import { createEndpointAction } from "@/app/dashboard/actions";
import { initialActionState } from "@/lib/action-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CopyButton } from "./copy-button";

export function EndpointCreateDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-3.5" />
          New endpoint
        </Button>
      </DialogTrigger>
      <DialogContent>
        {/* Mounting the form only while open resets the action state on close. */}
        {open ? <CreateForm onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(
    createEndpointAction,
    initialActionState,
  );

  if (state.ok && state.secret) {
    return (
      <>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Check className="size-4 text-success" />
            Endpoint subscribed
          </DialogTitle>
          <DialogDescription>{state.message}</DialogDescription>
        </DialogHeader>

        <Alert variant="warning">
          <ShieldCheck />
          <AlertDescription>
            This signing secret is shown exactly once. Store it where your
            receiver can read it — every delivery is signed with it.
          </AlertDescription>
        </Alert>

        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5">
          <code className="truncate font-mono text-[11px] text-foreground">
            {state.secret}
          </code>
          <CopyButton value={state.secret} variant="outline" />
        </div>

        <DialogFooter>
          <Button size="sm" onClick={onDone}>
            Done
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Subscribe an endpoint</DialogTitle>
        <DialogDescription>
          Relay validates the destination, creates the signing secret and starts
          fanning out matching events immediately.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2">
        <Label htmlFor="endpoint-url">Destination URL</Label>
        <Input
          id="endpoint-url"
          name="url"
          type="url"
          required
          placeholder="https://api.acme.dev/hooks"
          disabled={pending}
        />
        <p className="text-[10px] text-muted-foreground/70">
          Public HTTPS targets only. Private and loopback addresses are rejected.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="endpoint-events">Event types</Label>
        <Textarea
          id="endpoint-events"
          name="eventTypes"
          required
          rows={3}
          placeholder={"order.created, invoice.paid"}
          disabled={pending}
          className="font-mono text-xs"
        />
        <p className="text-[10px] text-muted-foreground/70">
          Comma or newline separated. Use <span className="font-mono">*</span> to
          subscribe to everything.
        </p>
      </div>

      {state.message && !state.ok ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <DialogFooter>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="size-3.5 animate-spin" />
              Creating…
            </>
          ) : (
            "Create endpoint"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
