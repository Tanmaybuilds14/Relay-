import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  Globe,
  KeyRound,
  ShieldCheck,
} from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import { getWorkspace } from "@/lib/workspace";
import { formatDate, maskKey } from "@/lib/format";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { RotateKeyCard } from "@/components/dashboard/rotate-key-card";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { StatsSkeleton } from "@/components/dashboard/skeletons";
import { PageHeader } from "@/components/dashboard/ui";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = {
  title: "API keys",
};

export default function SettingsPage() {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  const workspace = await getWorkspace(auth);
  if (!workspace) {
    return (
      <AuthGate
        state={{
          kind: "unconfigured",
          reason:
            "This session is verified, but no producer workspace could be resolved. Sign in again or check the producer mapping.",
          firebaseConfigured: auth.operator.mode === "firebase",
        }}
      />
    );
  }

  const apiBase = process.env.RELAY_API_URL ?? "http://127.0.0.1:3000";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Settings"
        title="API keys & access"
        description="Producer credentials, signing secrets and the API surface this workspace talks to. Keys never render in full after they are issued."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/docs#authentication">
              <BookOpen className="size-3.5" />
              Auth docs
            </Link>
          </Button>
        }
      />

      {workspace.operator.mode === "local-dev" ? (
        <Alert variant="warning">
          <AlertCircle />
          <AlertDescription>
            This console is running as the local development operator. Producer
            keys are resolved from RELAY_API_KEY, so hosted Firebase sign-in and
            self-serve provisioning are disabled.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" />
              Producer API key
            </CardTitle>
            <CardDescription>
              Bearer credential for ingest, endpoint and metrics calls.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2.5">
              <code className="truncate font-mono text-[11px] text-foreground">
                {maskKey(workspace.apiKey)}
              </code>
              <Badge variant="success">active</Badge>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-[10px]">
              <div>
                <dt className="uppercase tracking-[0.14em] text-muted-foreground">Producer</dt>
                <dd className="mt-1 truncate font-mono text-foreground" title={workspace.producerId}>
                  {workspace.producerId.slice(0, 8)}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.14em] text-muted-foreground">Created</dt>
                <dd className="mt-1 text-foreground">{formatDate(workspace.createdAt)}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.14em] text-muted-foreground">Last rotated</dt>
                <dd className="mt-1 text-foreground">
                  {workspace.apiKeyRotatedAt ? formatDate(workspace.apiKeyRotatedAt) : "never"}
                </dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.14em] text-muted-foreground">Operators</dt>
                <dd className="mt-1 text-foreground">{workspace.operators}</dd>
              </div>
            </dl>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              The full value is decrypted only inside the dashboard server to
              authenticate API calls. Store a copy in your deployment&apos;s
              secret manager before rotating.
            </p>
          </CardContent>
        </Card>

        <RotateKeyCard rotatedAt={workspace.apiKeyRotatedAt} />

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="size-4 text-primary" />
              API endpoint
            </CardTitle>
            <CardDescription>
              Where the dashboard sends producer-scoped requests.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border border-border bg-background px-3 py-2.5 font-mono text-[11px] text-foreground">
              {apiBase}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="font-mono">
                v1
              </Badge>
              <Badge variant="outline" className="font-mono">
                API 2026-11-01
              </Badge>
              <Badge variant="success">producer scoped</Badge>
            </div>
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Set <span className="font-mono text-foreground">RELAY_API_URL</span>{" "}
              on the dashboard server to point at a different API deployment.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary" />
              Endpoint signing secrets
            </CardTitle>
            <CardDescription>
              One HMAC secret per subscribed destination.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Signing secrets are scoped to individual endpoints and are shown
              once at creation. Rotate them from the endpoint menu; the previous
              secret keeps verifying during the overlap window.
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/endpoints">
                Manage endpoints
                <ArrowUpRight className="size-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Session</CardTitle>
            <CardDescription>
              Signed in as{" "}
              <span className="text-foreground">
                {workspace.operator.email ?? "the local development operator"}
              </span>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[10px] text-muted-foreground">
              <span>
                Mode:{" "}
                <span className="font-mono text-foreground">
                  {workspace.operator.mode}
                </span>
              </span>
              <span>
                UID:{" "}
                <span className="font-mono text-foreground">
                  {workspace.operator.uid.slice(0, 18)}
                </span>
              </span>
            </div>
            <div className="flex gap-2">
              <Button asChild size="sm" variant="ghost">
                <Link href="/dashboard/profile">Profile</Link>
              </Button>
              <SignOutButton />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
