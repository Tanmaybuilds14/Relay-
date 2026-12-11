import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, X } from "lucide-react";
import { getAuthState } from "@/lib/auth";
import { ensureRequestTime } from "@/lib/request-time";
import {
  ApiError,
  listDeliveries,
  type Delivery,
  type DeliveryStatus,
} from "@/lib/api";
import { AuthGate } from "@/components/dashboard/auth-gate";
import { DeliveryTable } from "@/components/dashboard/delivery-table";
import { TableSkeleton } from "@/components/dashboard/skeletons";
import { ApiErrorPanel, PageHeader } from "@/components/dashboard/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Deliveries",
};

const FILTERS: { label: string; value?: DeliveryStatus }[] = [
  { label: "All", value: undefined },
  { label: "Pending", value: "pending" },
  { label: "Succeeded", value: "succeeded" },
  { label: "Dead", value: "dead" },
];

interface DeliveriesSearch {
  status?: string | string[];
  endpointId?: string | string[];
}

function parseStatus(value: string | string[] | undefined): DeliveryStatus | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "pending" || raw === "succeeded" || raw === "dead"
    ? raw
    : undefined;
}

function parseEndpoint(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && /^[0-9a-f-]{36}$/i.test(raw) ? raw : undefined;
}

export default function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<DeliveriesSearch>;
}) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <Deliveries searchParams={searchParams} />
    </Suspense>
  );
}

async function Deliveries({ searchParams }: { searchParams: Promise<DeliveriesSearch> }) {
  await ensureRequestTime();

  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthGate state={auth} />;
  }

  const params = await searchParams;
  const status = parseStatus(params.status);
  const endpointId = parseEndpoint(params.endpointId);

  let all: Delivery[];
  try {
    all = await listDeliveries(auth.apiKey, { limit: 100 });
  } catch (error) {
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError
            ? error.message
            : "Failed to load deliveries."
        }
      />
    );
  }

  const scoped = endpointId
    ? all.filter((delivery) => delivery.endpointId === endpointId)
    : all;
  const deliveries: Delivery[] = status
    ? scoped.filter((delivery) => delivery.status === status)
    : scoped;

  const counts = scoped.reduce(
      (accumulator, delivery) => {
        accumulator[delivery.status] += 1;
        return accumulator;
      },
      { pending: 0, succeeded: 0, dead: 0 },
    );

    const endpointUrl = scoped[0]?.endpointUrl;

    function filterHref(value?: DeliveryStatus): string {
      const query = new URLSearchParams();
      if (value) query.set("status", value);
      if (endpointId) query.set("endpointId", endpointId);
      const suffix = query.toString();
      return suffix ? `/dashboard/deliveries?${suffix}` : "/dashboard/deliveries";
    }

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="Deliveries"
          title="Delivery ledger"
          description="Every fan-out for this producer, newest first. Open a delivery to inspect its payload and attempt history, or replay it from the dead-letter queue."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/endpoints">
                Manage endpoints
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          }
        />

        {endpointId ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/20 bg-primary/[0.05] px-3 py-2 text-[10px] text-muted-foreground">
            <span className="text-primary">Endpoint filter</span>
            <span className="truncate font-mono text-foreground">
              {endpointUrl ?? endpointId.slice(0, 8)}
            </span>
            <Link
              href={status ? `/dashboard/deliveries?status=${status}` : "/dashboard/deliveries"}
              className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" /> clear
            </Link>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((filter) => {
            const count = filter.value ? counts[filter.value] : scoped.length;
            const active = filter.value === status;
            return (
              <Link
                key={filter.label}
                href={filterHref(filter.value)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] transition-colors",
                  active
                    ? "border-primary/35 bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {filter.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[9px]",
                    active ? "bg-primary/15" : "bg-muted",
                  )}
                >
                  {count}
                </span>
              </Link>
            );
          })}
          <span className="ml-auto text-[10px] text-muted-foreground">
            Showing {deliveries.length} of {all.length} recent deliveries
          </span>
        </div>

        <Card>
          <CardContent className="px-0 py-0">
            <DeliveryTable deliveries={deliveries} />
          </CardContent>
        </Card>

        <p className="text-[10px] leading-relaxed text-muted-foreground/70">
          The ledger keeps 100 deliveries per view. Dead deliveries remain
          replayable for the retention window; replaying resets the attempt
          sequence but keeps the original attempt history.
        </p>
      </div>
    );
}
