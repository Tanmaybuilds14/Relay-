import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Send,
  ShieldCheck,
  Timer,
  Webhook,
  Zap,
} from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import {
  ApiError,
  getMetrics,
  listDeliveries,
  listEndpoints,
  type Delivery,
  type Endpoint,
  type MetricsResponse,
} from "@/lib/api";
import { relativeTime, shortUrl } from "@/lib/format";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { CopyButton } from "@/components/dashboard/copy-button";
import { DeliveryTable } from "@/components/dashboard/delivery-table";
import { EndpointCreateDialog } from "@/components/dashboard/endpoint-create-dialog";
import { OverviewSkeleton } from "@/components/dashboard/skeletons";
import {
  ActiveBadge,
  ApiErrorPanel,
  PageHeader,
  StatCard,
} from "@/components/dashboard/ui";
import { DeliveryAreaChart } from "@/components/charts/delivery-area";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = {
  title: "Overview",
};

const QUICKSTART = `curl -X POST "$RELAY_API_URL/v1/events" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"type":"order.created","payload":{"id":"ord_1042"}}'`;

export default function OverviewPage() {
  return (
    <Suspense fallback={<OverviewSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  let loaded: {
    metrics: MetricsResponse;
    endpoints: Endpoint[];
    deliveries: Delivery[];
  };
  try {
    const [metrics, endpoints, deliveries] = await Promise.all([
      getMetrics(auth.apiKey, 7),
      listEndpoints(auth.apiKey),
      listDeliveries(auth.apiKey, { limit: 100 }),
    ]);
    loaded = { metrics, endpoints, deliveries };
  } catch (error) {
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError
            ? error.message
            : "Failed to load the dashboard."
        }
      />
    );
  }

  const { metrics, endpoints, deliveries } = loaded;
  const activeEndpoints = endpoints.filter((endpoint) => endpoint.active).length;

  return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Overview"
          title="Delivery health"
          description="A seven-day read on ingest volume, delivery outcomes, retry latency and everything currently waiting in the dead-letter queue."
          actions={
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/dashboard/metrics">
                  View metrics
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
              <EndpointCreateDialog />
            </>
          }
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Events published"
            value={metrics.totals.events}
            hint="last 7 days"
            icon={Zap}
          />
          <StatCard
            label="Success rate"
            value={metrics.totals.successRate}
            decimals={1}
            suffix="%"
            hint={`${metrics.totals.succeeded} succeeded · ${metrics.totals.dead} dead`}
            icon={ShieldCheck}
            tone={metrics.totals.successRate >= 99 ? "success" : "warning"}
            href="/dashboard/metrics"
          />
          <StatCard
            label="p95 latency"
            value={metrics.totals.p95LatencyMs}
            suffix=" ms"
            hint={`${metrics.totals.attempts} attempts · p50 ${metrics.totals.p50LatencyMs} ms`}
            icon={Timer}
            tone="info"
          />
          <StatCard
            label="Dead letters"
            value={metrics.totals.dead}
            hint="inspectable and replayable"
            icon={AlertTriangle}
            tone={metrics.totals.dead > 0 ? "danger" : "success"}
            href="/dashboard/deliveries?status=dead"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
              <div>
                <CardTitle>Delivery volume</CardTitle>
                <CardDescription className="mt-1">
                  Succeeded, dead and in-flight deliveries per day.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/metrics">
                  Details <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            <CardContent className="px-2 pt-3 pb-3">
              <DeliveryAreaChart data={metrics.series} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Send className="size-4 text-primary" />
                Send your first event
              </CardTitle>
              <CardDescription>
                Your producer key stays server-side. Read it from Settings or
                your secret manager, never the browser.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <pre className="overflow-x-auto rounded-lg border border-border bg-background p-3 font-mono text-[10px] leading-relaxed text-muted-foreground">
                <code>{QUICKSTART}</code>
              </pre>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CopyButton value={QUICKSTART} variant="outline" label="Copy curl" />
                <Button asChild variant="ghost" size="sm">
                  <Link href="/docs#quickstart">
                    <BookOpen className="size-3.5" />
                    Quickstart
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
              <div>
                <CardTitle>Recent deliveries</CardTitle>
                <CardDescription className="mt-1">
                  The latest {Math.min(deliveries.length, 8)} attempts across all
                  endpoints.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/deliveries">
                  View all <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            <CardContent className="px-0 pt-4 pb-0">
              <DeliveryTable
                deliveries={deliveries.slice(0, 8)}
                emptyAction={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/dashboard/endpoints">Subscribe an endpoint</Link>
                  </Button>
                }
              />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
              <div>
                <CardTitle>Endpoints</CardTitle>
                <CardDescription className="mt-1">
                  {activeEndpoints} of {endpoints.length} active
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/endpoints">
                  Manage <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            <CardContent className="px-0 pt-2 pb-2">
              {endpoints.length === 0 ? (
                <div className="px-5 py-10 text-center">
                  <Webhook className="mx-auto size-5 text-muted-foreground" />
                  <p className="mt-3 text-xs font-medium text-foreground">
                    No endpoints yet
                  </p>
                  <p className="mx-auto mt-1 max-w-xs text-[11px] leading-relaxed text-muted-foreground">
                    Subscribe a URL and Relay starts fanning out matching events
                    immediately.
                  </p>
                  <div className="mt-4 flex justify-center">
                    <EndpointCreateDialog />
                  </div>
                </div>
              ) : (
                <ul className="divide-y divide-border/70">
                  {endpoints.slice(0, 5).map((endpoint) => (
                    <li key={endpoint.id} className="px-5 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11px] text-foreground">
                          {shortUrl(endpoint.url)}
                        </span>
                        <ActiveBadge active={endpoint.active} />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        {endpoint.eventTypes.slice(0, 3).map((type) => (
                          <span
                            key={type}
                            className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[9px] text-muted-foreground"
                          >
                            {type}
                          </span>
                        ))}
                        {endpoint.eventTypes.length > 3 ? (
                          <span className="text-[9px] text-muted-foreground">
                            +{endpoint.eventTypes.length - 3}
                          </span>
                        ) : null}
                        <span className="ml-auto text-[9px] text-muted-foreground">
                          {relativeTime(endpoint.createdAt)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    );
}
