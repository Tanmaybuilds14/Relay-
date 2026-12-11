"use client";

import { useActionState } from "react";
import { AlertCircle, KeyRound, Loader2, ShieldAlert } from "lucide-react";
import { rotateApiKeyAction } from "@/app/dashboard/actions";
import { initialActionState } from "@/lib/action-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CopyButton } from "./copy-button";

export function RotateKeyCard({ rotatedAt }: { rotatedAt: string | null }) {
  const [state, action, pending] = useActionState(
    rotateApiKeyAction,
    initialActionState,
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="size-4 text-primary" />
          Rotate producer API key
        </CardTitle>
        <CardDescription>
          Invalidates the current key immediately and issues a new one for this
          producer.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {state.ok && state.secret ? (
          <>
            <Alert variant="warning">
              <ShieldAlert />
              <AlertDescription>
                Copy this key now. It is shown once and never again — the
                dashboard only stores an encrypted copy for server-side calls.
              </AlertDescription>
            </Alert>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5">
              <code className="truncate font-mono text-[11px] text-foreground">
                {state.secret}
              </code>
              <CopyButton value={state.secret} variant="outline" />
            </div>
          </>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {rotatedAt
              ? `Last rotated ${new Date(rotatedAt).toLocaleString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}.`
              : "This key has never been rotated from the dashboard."}{" "}
            Services using the old key start failing authentication as soon as
            you confirm.
          </p>
        )}

        {state.message && !state.ok ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}

        <form action={action}>
          <Button type="submit" size="sm" variant="outline" disabled={pending}>
            {pending ? (
              <>
                <Loader2 className="size-3.5 animate-spin" />
                Rotating…
              </>
            ) : (
              "Rotate key"
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
