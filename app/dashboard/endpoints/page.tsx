import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, Radio, Webhook } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import { ApiError, listEndpoints, type Endpoint } from "@/lib/api";
import { formatDate, shortUrl } from "@/lib/format";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { EndpointActions } from "@/components/dashboard/endpoint-actions";
import { EndpointCreateDialog } from "@/components/dashboard/endpoint-create-dialog";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import {
  ActiveBadge,
  ApiErrorPanel,
  EmptyState,
  PageHeader,
} from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = {
  title: "Endpoints",
};

export default function EndpointsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} />}>
      <Endpoints />
    </Suspense>
  );
}

async function Endpoints() {
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  let endpoints: Endpoint[];
  try {
    endpoints = await listEndpoints(auth.apiKey);
  } catch (error) {
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError ? error.message : "Failed to load endpoints."
        }
      />
    );
  }

  const active = endpoints.filter((endpoint) => endpoint.active).length;
  const subscriptions = endpoints.reduce(
    (sum, endpoint) => sum + endpoint.eventTypes.length,
    0,
  );

  return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Endpoints"
          title="Subscribed destinations"
          description="Every URL this producer fans out to. Pause a destination without deleting it, rotate its signing secret, or push its dead-letter backlog back through the retry engine."
          actions={<EndpointCreateDialog />}
        />

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: "Endpoints", value: endpoints.length, hint: "producer scoped" },
            { label: "Active", value: active, hint: `${endpoints.length - active} paused` },
            { label: "Subscriptions", value: subscriptions, hint: "event type bindings" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-border bg-card px-4 py-3"
            >
              <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                {stat.label}
              </p>
              <p className="mt-1.5 font-mono text-xl text-foreground">{stat.value}</p>
              <p className="mt-0.5 text-[10px] text-muted-foreground">{stat.hint}</p>
            </div>
          ))}
        </div>

        {endpoints.length === 0 ? (
          <Card>
            <EmptyState
              title="No endpoints yet"
              description="A destination URL plus the event types it cares about is all Relay needs. The signing secret is returned once when you create it."
              action={<EndpointCreateDialog />}
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {endpoints.map((endpoint) => (
              <Card key={endpoint.id} className="transition-colors hover:border-border/80">
                <CardContent className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-[13px] text-foreground">
                        {shortUrl(endpoint.url)}
                      </span>
                      <ActiveBadge active={endpoint.active} />
                    </div>
                    <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground/70">
                      {endpoint.url}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-1">
                      {endpoint.eventTypes.length > 0 ? (
                        endpoint.eventTypes.map((type) => (
                          <span
                            key={type}
                            className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground"
                          >
                            {type}
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] text-muted-foreground">
                          No event types
                        </span>
                      )}
                    </div>

                    <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                      <span>Created {formatDate(endpoint.createdAt)}</span>
                      <span className="font-mono">API {endpoint.apiVersion}</span>
                      <span className="font-mono">{endpoint.id.slice(0, 8)}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/dashboard/deliveries?endpointId=${endpoint.id}`}>
                        Deliveries
                        <ArrowUpRight className="size-3" />
                      </Link>
                    </Button>
                    <EndpointActions
                      endpointId={endpoint.id}
                      active={endpoint.active}
                    />
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-card/50 px-4 py-3 text-[10px] leading-relaxed text-muted-foreground">
          <Radio className="mt-0.5 size-3.5 shrink-0 text-primary" />
          <p>
            Delivery secrets are encrypted at rest and never returned after
            creation. Rotating from the menu keeps the previous secret valid for
            a short overlap so receivers can roll keys without downtime.
          </p>
        </div>

        <div className="flex items-start gap-2 px-1 text-[10px] leading-relaxed text-muted-foreground/70">
          <Webhook className="mt-0.5 size-3.5 shrink-0" />
          <p>
            Pausing an endpoint stops new fan-out but keeps its ledger and
            backlog intact. Resume it and pending deliveries continue where they
            left off.
          </p>
        </div>
      </div>
    );
}
