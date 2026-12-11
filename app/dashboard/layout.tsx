import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import { getWorkspace } from "@/lib/workspace";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { Sidebar } from "@/components/dashboard/sidebar";
import { Topbar } from "@/components/dashboard/topbar";
import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<ShellSkeleton />}>
      <DashboardFrame>{children}</DashboardFrame>
    </Suspense>
  );
}

async function DashboardFrame({ children }: { children: React.ReactNode }) {
  // The session cookie and the token's expiry clock only exist at request time.
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  const workspace = await getWorkspace();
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

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        workspaceName={workspace.name}
        producerId={workspace.producerId}
      />
      <div className="min-h-screen lg:pl-64">
        <Topbar
          email={workspace.operator.email}
          workspaceName={workspace.name}
          mode={workspace.operator.mode}
        />
        <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

function ShellSkeleton() {
  return (
    <div className="flex min-h-screen">
      <div className="hidden w-64 border-r border-border bg-sidebar p-5 lg:block">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="mt-8 h-16 w-full" />
        <div className="mt-8 space-y-2">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-8 w-full" />
          ))}
        </div>
      </div>
      <div className="flex-1">
        <div className="h-14 border-b border-border" />
        <div className="mx-auto max-w-6xl space-y-4 px-8 py-8">
          <Skeleton className="h-9 w-56" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-28 w-full" />
            ))}
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    </div>
  );
}
