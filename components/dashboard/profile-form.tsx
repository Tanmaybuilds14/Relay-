"use client";

import { useActionState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { updateProfileAction } from "@/app/dashboard/actions";
import { initialActionState } from "@/lib/action-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ProfileForm({ name }: { name: string }) {
  const [state, action, pending] = useActionState(
    updateProfileAction,
    initialActionState,
  );

  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="workspace-name">Workspace name</Label>
        <Input
          id="workspace-name"
          name="name"
          defaultValue={name}
          minLength={2}
          maxLength={80}
          required
          disabled={pending}
        />
        <p className="text-[10px] text-muted-foreground/70">
          Shown in the console, on invoices and in the sidebar.
        </p>
      </div>

      {state.message ? (
        <Alert variant={state.ok ? "success" : "destructive"}>
          {state.ok ? <Check /> : <AlertCircle />}
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" size="sm" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="size-3.5 animate-spin" />
            Saving…
          </>
        ) : (
          "Save changes"
        )}
      </Button>
    </form>
  );
}
