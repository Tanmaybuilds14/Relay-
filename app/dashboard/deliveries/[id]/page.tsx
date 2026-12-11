import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Clock, RotateCcw } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import { ApiError, getDelivery, type DeliveryDetail } from "@/lib/api";
import { formatDateTime, shortUrl } from "@/lib/format";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { CopyButton } from "@/components/dashboard/copy-button";
import { ReplayDeliveryButton } from "@/components/dashboard/replay-button";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import {
  ApiErrorPanel,
  PageHeader,
  StatusBadge,
} from "@/components/dashboard/ui";
import { CodeBlock } from "@/components/docs/code-block";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Delivery detail",
};

function statusColor(code: number | null): string {
  if (code === null) return "text-destructive";
  if (code >= 200 && code < 300) return "text-success";
  if (code >= 500) return "text-destructive";
  if (code >= 400) return "text-warning";
  return "text-foreground";
}

export default function DeliveryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<TableSkeleton rows={5} />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  const { id } = await params;

  let detail: DeliveryDetail;
  try {
    detail = await getDelivery(auth.apiKey, id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      notFound();
    }
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError
            ? error.message
            : "Failed to load the delivery."
        }
      />
    );
  }

  const { delivery, event, attempts } = detail;
  const latest = attempts[0];
  const payload = JSON.stringify(event.payload, null, 2);

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard/deliveries"
        className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Back to deliveries
      </Link>

      <PageHeader
        eyebrow={event.type}
        title={shortUrl(delivery.endpointUrl)}
        description={`Event ${event.id} · delivery ${delivery.id}`}
        actions={<StatusBadge status={delivery.status} />}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Attempts recorded", value: String(attempts.length), icon: RotateCcw },
          { label: "Current attempt", value: `${delivery.attempt} / 8`, icon: Clock },
          {
            label: "Latest status",
            value: latest?.statusCode?.toString() ?? "network error",
            icon: Clock,
            className: latest ? statusColor(latest.statusCode) : "text-destructive",
          },
          {
            label: "Latest latency",
            value: latest ? `${latest.latencyMs} ms` : "—",
            icon: Clock,
          },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className="rounded-xl border border-border bg-card px-4 py-3"
            >
              <div className="flex items-center justify-between">
                <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  {stat.label}
                </p>
                <Icon className="size-3.5 text-muted-foreground/60" />
              </div>
              <p
                className={cn(
                  "mt-2 font-mono text-lg text-foreground",
                  stat.className,
                )}
              >
                {stat.value}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Attempt history</CardTitle>
            <CardDescription>
              Newest first. Every status code, latency and transport error the
              worker observed.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0">
            {attempts.length === 0 ? (
              <div className="px-5 pb-6 text-xs text-muted-foreground">
                Nothing has been attempted yet. The worker will pick this
                delivery up shortly.
              </div>
            ) : (
              <ol className="relative space-y-3 px-5 pb-5">
                {attempts.map((attempt) => (
                  <li key={`${attempt.number}-${attempt.createdAt}`} className="flex gap-3">
                    <span className="mt-1 grid size-6 shrink-0 place-items-center rounded-full border border-border bg-background font-mono text-[10px] text-muted-foreground">
                      {attempt.number}
                    </span>
                    <div className="min-w-0 flex-1 rounded-lg border border-border/70 bg-background/30 px-3 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={cn(
                            "font-mono text-xs",
                            statusColor(attempt.statusCode),
                          )}
                        >
                          {attempt.statusCode ?? "network error"}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {formatDateTime(attempt.createdAt)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                        <span className="font-mono">{attempt.latencyMs} ms</span>
                        {attempt.error ? (
                          <span className="truncate text-destructive">
                            {attempt.error}
                          </span>
                        ) : (
                          <span>delivered without a transport error</span>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader className="flex-row items-start justify-between gap-2">
              <div>
                <CardTitle>Event payload</CardTitle>
                <CardDescription className="mt-1">
                  {formatDateTime(event.createdAt)}
                </CardDescription>
              </div>
              <CopyButton value={payload} label="Copy JSON" />
            </CardHeader>
            <CardContent>
              <CodeBlock code={payload} title="payload.json" language="json" />
            </CardContent>
          </Card>

          {delivery.status === "dead" ? (
            <Card className="border-destructive/25">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <RotateCcw className="size-4 text-destructive" />
                  Replay from the dead-letter queue
                </CardTitle>
                <CardDescription>
                  Requeues this delivery with a fresh attempt sequence against the
                  endpoint as it is configured now.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ReplayDeliveryButton deliveryId={delivery.id} />
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
