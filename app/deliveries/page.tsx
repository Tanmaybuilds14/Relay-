import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  ApiError,
  listDeliveries,
  type Delivery,
  type DeliveryStatus,
} from "@/lib/api";
import { getAuthState } from "@/lib/auth";
import { DeliveryTable } from "../components/delivery-table";
import {
  ApiErrorPanel,
  AuthSetupPanel,
  Card,
  PageHeader,
  Skeleton,
} from "../components/ui";

type StatusFilter = DeliveryStatus | undefined;

const FILTERS: { label: string; value?: DeliveryStatus }[] = [
  { label: "All" },
  { label: "Pending", value: "pending" },
  { label: "Succeeded", value: "succeeded" },
  { label: "Dead", value: "dead" },
];

export default function DeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Deliveries"
        title="Delivery log"
        description="Every delivery attempt for this producer, newest first. Open a delivery to inspect its payload, attempts and replay it when it is dead."
      />
      <Suspense fallback={<Skeleton rows={7} />}>
        <DeliveriesList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function parseStatus(value: string | string[] | undefined): StatusFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "pending" || raw === "succeeded" || raw === "dead"
    ? raw
    : undefined;
}

async function DeliveriesList({
  searchParams,
}: {
  searchParams: Promise<{ status?: string | string[] }>;
}) {
  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthSetupPanel state={auth} />;
  }

  const status = parseStatus((await searchParams).status);

  let deliveries: Delivery[];
  try {
    deliveries = await listDeliveries(auth.apiKey, { status, limit: 100 });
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

  return (
    <div className="space-y-5">
      <nav className="flex flex-wrap items-center gap-2" aria-label="Filter by status">
        {FILTERS.map((filter) => {
          const isActive = filter.value === status;
          return (
            <Link
              key={filter.label}
              href={
                filter.value
                  ? `/deliveries?status=${filter.value}`
                  : "/deliveries"
              }
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                isActive
                  ? "border-brand/40 bg-brand/10 text-brand"
                  : "border-line bg-surface text-muted hover:bg-raised hover:text-ink"
              }`}
            >
              {filter.label}
            </Link>
          );
        })}
        <span className="ml-auto text-xs text-muted">
          Showing up to 100 deliveries
        </span>
      </nav>

      <Card>
        <DeliveryTable deliveries={deliveries} />
      </Card>
    </div>
  );
}
