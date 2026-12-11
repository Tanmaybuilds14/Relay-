import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowUpRight, ShieldCheck, Timer, TriangleAlert, Zap } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import { ApiError, getMetrics, type MetricsResponse } from "@/lib/api";
import { formatPercent, shortUrl } from "@/lib/format";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { RangeLinks } from "@/components/dashboard/range-links";
import { StatsSkeleton } from "@/components/dashboard/skeletons";
import { ApiErrorPanel, EmptyState, PageHeader, StatCard } from "@/components/dashboard/ui";
import { DeliveryAreaChart } from "@/components/charts/delivery-area";
import { EventsBarChart } from "@/components/charts/events-bar";
import { OutcomeDonut } from "@/components/charts/outcome-donut";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata = {
  title: "Metrics",
};

const RANGES = new Set([7, 14, 30]);

export default function MetricsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string | string[] }>;
}) {
  return (
    <Suspense fallback={<StatsSkeleton />}>
      <Metrics searchParams={searchParams} />
    </Suspense>
  );
}

async function Metrics({
  searchParams,
}: {
  searchParams: Promise<{ days?: string | string[] }>;
}) {
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  const raw = (await searchParams).days;
  const parsed = Number(Array.isArray(raw) ? raw[0] : raw);
  const days = Number.isInteger(parsed) && RANGES.has(parsed) ? parsed : 7;

  let metrics: MetricsResponse;
  try {
    metrics = await getMetrics(auth.apiKey, days);
  } catch (error) {
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError ? error.message : "Failed to load metrics."
        }
      />
    );
  }

  const totals = metrics.totals;

  return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Metrics"
          title="Delivery performance"
          description="Every number is derived from the delivery ledger, so it reflects what actually happened to each attempt — not a sampled log stream."
          actions={<RangeLinks days={days} />}
        />

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Events published"
            value={totals.events}
            hint={`${days}-day window`}
            icon={Zap}
          />
          <StatCard
            label="Attempts recorded"
            value={totals.attempts}
            hint={`${totals.deliveries} deliveries`}
            icon={ShieldCheck}
          />
          <StatCard
            label="Success rate"
            value={totals.successRate}
            decimals={1}
            suffix="%"
            hint={`${totals.succeeded} succeeded · ${totals.dead} dead`}
            tone={totals.successRate >= 99 ? "success" : "warning"}
            icon={ShieldCheck}
          />
          <StatCard
            label="p95 attempt latency"
            value={totals.p95LatencyMs}
            suffix=" ms"
            hint={`p50 ${totals.p50LatencyMs} ms · avg ${totals.avgLatencyMs} ms`}
            icon={Timer}
            tone="info"
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Delivery outcomes over time</CardTitle>
            <CardDescription>
              Daily succeeded, dead and pending deliveries for the selected window.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-2 pb-3">
            <DeliveryAreaChart data={metrics.series} height={300} />
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle>Ingest volume</CardTitle>
              <CardDescription>Events accepted per day.</CardDescription>
            </CardHeader>
            <CardContent className="px-2 pb-3">
              <EventsBarChart data={metrics.series} />
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Outcome split</CardTitle>
              <CardDescription>
                Success rate excludes deliveries still in flight.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <OutcomeDonut
                succeeded={totals.succeeded}
                dead={totals.dead}
                pending={totals.pending}
                successRate={totals.successRate}
              />
              <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                {[
                  { label: "Succeeded", value: totals.succeeded, className: "text-success" },
                  { label: "Dead", value: totals.dead, className: "text-destructive" },
                  { label: "Pending", value: totals.pending, className: "text-warning" },
                ].map((item) => (
                  <div key={item.label} className="rounded-md border border-border/70 bg-background/30 py-2">
                    <p className={`font-mono text-sm ${item.className}`}>{item.value}</p>
                    <p className="mt-0.5 text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                      {item.label}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TriangleAlert className="size-4 text-warning" />
              Endpoints needing attention
            </CardTitle>
            <CardDescription>
              Ranked by dead letters in the selected window.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {metrics.topFailingEndpoints.length === 0 ? (
              <EmptyState
                title="Nothing is failing"
                description="No endpoint produced a dead delivery in this window. The queue is clear."
              />
            ) : (
              <ul className="divide-y divide-border/70">
                {metrics.topFailingEndpoints.map((endpoint) => (
                  <li
                    key={endpoint.id}
                    className="flex flex-wrap items-center gap-3 px-5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-mono text-[11px] text-foreground">
                        {shortUrl(endpoint.url)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {endpoint.dead} dead of {endpoint.total} deliveries
                      </p>
                    </div>
                    <Badge variant="danger">{formatPercent(endpoint.failureRate)} failed</Badge>
                    <Link
                      href={`/dashboard/deliveries?status=dead`}
                      className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-primary"
                    >
                      Inspect <ArrowUpRight className="size-3" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    );
}
