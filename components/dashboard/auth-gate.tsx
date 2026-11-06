import Link from "next/link";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import type { AuthState } from "@/lib/auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Logo } from "@/components/visuals/logo";

export function AuthGate({
  state,
}: {
  state: Exclude<AuthState, { kind: "ready" } | { kind: "anonymous" }>;
}) {
  const unmapped = state.kind === "unmapped";

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-background px-5 py-16">
      <div className="bg-grid pointer-events-none absolute inset-0 opacity-30 mask-fade-b" />
      <div className="relative w-full max-w-xl">
        <div className="mb-8 flex items-center justify-between">
          <Logo />
          <Button asChild variant="ghost" size="sm">
            <Link href="/">
              <ArrowLeft className="size-3.5" />
              Back to site
            </Link>
          </Button>
        </div>

        <Card>
          <CardHeader>
            <span className="mb-2 grid size-9 place-items-center rounded-lg border border-warning/25 bg-warning/10 text-warning">
              <AlertTriangle className="size-4" />
            </span>
            <CardTitle className="text-base">
              {unmapped
                ? "This account is not linked to a producer yet"
                : "Dashboard authentication is not configured"}
            </CardTitle>
            <CardDescription>{state.reason}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Alert variant={unmapped ? "warning" : "default"}>
              <AlertDescription>
                {unmapped
                  ? "Link this Firebase uid to an existing producer, then refresh. The command also rotates that producer's key and stores it encrypted for this dashboard."
                  : "Set the Firebase project on the dashboard server, or enable the single-operator local development fallback."}
              </AlertDescription>
            </Alert>

            {unmapped ? (
              <pre className="overflow-x-auto rounded-lg border border-border bg-[#0d0c0e] p-4 font-mono text-[11px] leading-relaxed text-muted-foreground">
{`pnpm --filter @relay/api link-user -- \\
  --uid ${state.operator.uid} \\
  --producer <producer-uuid>`}
              </pre>
            ) : (
              <pre className="overflow-x-auto rounded-lg border border-border bg-[#0d0c0e] p-4 font-mono text-[11px] leading-relaxed text-muted-foreground">
{`# hosted auth
FIREBASE_PROJECT_ID=your-firebase-project
NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_APP_ID=...

# local only
RELAY_API_KEY=rk_live_...
RELAY_DASHBOARD_DEV_AUTH=true`}
              </pre>
            )}

            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href="/docs#authentication">Authentication docs</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/sign-in">Back to sign in</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
