import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import { getWorkspace } from "@/lib/workspace";
import { getMetrics, type MetricsResponse } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { ProfileForm } from "@/components/dashboard/profile-form";
import { SignOutButton } from "@/components/dashboard/sign-out-button";
import { StatsSkeleton } from "@/components/dashboard/skeletons";
import { PageHeader, StatCard } from "@/components/dashboard/ui";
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
  title: "Profile",
};

function initials(name: string, email: string | null): string {
  const source = name || email || "Relay";
  return source
    .split(/[@\s._-]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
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

  let metrics: MetricsResponse | null = null;
  try {
    metrics = await getMetrics(auth.apiKey, 7);
  } catch {
    // The profile is still useful when the metrics API is unavailable.
  }

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Profile"
        title="Workspace profile"
        description="The producer behind this session, the operators who can reach it, and the delivery footprint it has accumulated."
        actions={<SignOutButton />}
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardContent className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center">
            <span className="grid size-16 shrink-0 place-items-center rounded-2xl border border-primary/25 bg-primary/10 font-serif text-2xl italic text-primary">
              {initials(workspace.name, workspace.operator.email)}
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold tracking-tight text-foreground">
                {workspace.name}
              </h2>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {workspace.operator.email ?? "Local development operator"}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge variant={workspace.operator.mode === "firebase" ? "primary" : "warning"}>
                  {workspace.operator.mode === "firebase" ? "Firebase session" : "local dev"}
                </Badge>
                <Badge variant="outline">
                  {workspace.operators} operator{workspace.operators === 1 ? "" : "s"}
                </Badge>
              </div>
            </div>
          </CardContent>
          <div className="border-t border-border px-5 py-5">
            <h3 className="text-xs font-medium text-foreground">Rename workspace</h3>
            <p className="mt-1 mb-4 text-[10px] text-muted-foreground">
              This is the producer name shown across the console.
            </p>
            <ProfileForm name={workspace.name} />
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserRound className="size-4 text-primary" />
              Account
            </CardTitle>
            <CardDescription>The identity behind this session.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { label: "Email", value: workspace.operator.email ?? "not set" },
              {
                label: "User id",
                value: workspace.operator.uid,
                mono: true,
              },
              { label: "Member since", value: formatDate(workspace.createdAt) },
              {
                label: "Producer",
                value: workspace.producerId,
                mono: true,
              },
            ].map((row) => (
              <div key={row.label} className="border-b border-border/60 pb-2.5 last:border-0 last:pb-0">
                <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  {row.label}
                </p>
                <p
                  className={`mt-1 truncate text-[11px] text-foreground ${row.mono ? "font-mono" : ""}`}
                  title={row.value}
                >
                  {row.value}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Endpoints"
          value={metrics?.totals.endpoints ?? 0}
          hint={`${metrics?.totals.activeEndpoints ?? 0} active`}
          icon={ShieldCheck}
        />
        <StatCard
          label="Events (7d)"
          value={metrics?.totals.events ?? 0}
          hint="published into the ledger"
        />
        <StatCard
          label="Success rate"
          value={metrics?.totals.successRate ?? 0}
          decimals={1}
          suffix="%"
          hint="succeeded vs. dead"
          tone={(metrics?.totals.successRate ?? 0) >= 99 ? "success" : "warning"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" />
              Access & security
            </CardTitle>
            <CardDescription>
              Producer keys are server-side only. Rotate them from API keys when
              an integration or teammate leaves.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/settings">Manage API keys</Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href="/docs#authentication">
                <BookOpen className="size-3.5" />
                Authentication docs
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Session</CardTitle>
            <CardDescription>
              The dashboard verifies a Firebase ID token on every request and
              stores it in an HttpOnly cookie.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-[10px] text-muted-foreground">
            <p>
              Profile changes apply immediately and stay scoped to this
              producer.
            </p>
            <p>
              Signing out clears the session cookie. The producer key remains
              encrypted server-side and is re-decrypted on the next sign-in.
            </p>
            <SignOutButton className="mt-2" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
