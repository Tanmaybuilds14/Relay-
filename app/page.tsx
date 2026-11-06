import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ApiError,
  listDeliveries,
  listEndpoints,
  type Delivery,
  type Endpoint,
} from "@/lib/api";
import { getAuthState } from "@/lib/auth";
import { DeliveryTable } from "./components/delivery-table";
import { SignOutButton } from "./components/sign-out-button";
import {
  ActiveBadge,
  ApiErrorPanel,
  AuthSetupPanel,
  Card,
  PageHeader,
  Skeleton,
  Stat,
  formatDateTime,
  shortUrl,
} from "./components/ui";

export default function OverviewPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Overview"
        title="Delivery health"
        description="Recent traffic, endpoint status and the dead-letter queue for the producer this dashboard is mapped to."
      />
      <Suspense fallback={<Skeleton rows={4} />}>
        <Overview />
      </Suspense>
    </div>
  );
}

async function Overview() {
  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthSetupPanel state={auth} />;
  }

  let endpoints: Endpoint[];
  let deliveries: Delivery[];
  try {
    [endpoints, deliveries] = await Promise.all([
      listEndpoints(auth.apiKey),
      listDeliveries(auth.apiKey, { limit: 100 }),
    ]);
  } catch (error) {
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError
            ? error.message
            : "Failed to load dashboard data."
        }
      />
    );
  }

  const counts = deliveries.reduce(
    (accumulator, delivery) => {
      accumulator[delivery.status] += 1;
      return accumulator;
    },
    { pending: 0, succeeded: 0, dead: 0 },
  );
  const activeEndpoints = endpoints.filter((endpoint) => endpoint.active).length;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Endpoints"
          value={endpoints.length}
          hint={`${activeEndpoints} active`}
        />
        <Stat
          label="Succeeded"
          value={counts.succeeded}
          hint="last 100 deliveries"
          tone="good"
        />
        <Stat
          label="Pending"
          value={counts.pending}
          hint="last 100 deliveries"
          tone="warn"
        />
        <Stat
          label="Dead (DLQ)"
          value={counts.dead}
          hint="last 100 deliveries"
          tone="bad"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card
          title="Recent deliveries"
          description="The 8 most recently updated deliveries."
          className="lg:col-span-3"
          actions={
            <Link
              href="/deliveries"
              className="text-xs text-brand hover:underline"
            >
              View all
            </Link>
          }
        >
          <DeliveryTable deliveries={deliveries.slice(0, 8)} />
        </Card>

        <Card
          title="Endpoints"
          description="Subscribed customer URLs."
          className="lg:col-span-2"
          actions={
            <Link
              href="/endpoints"
              className="text-xs text-brand hover:underline"
            >
              Manage
            </Link>
          }
        >
          {endpoints.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted">
              No endpoints yet. Create one through the API to start delivering.
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {endpoints.slice(0, 6).map((endpoint) => (
                <li key={endpoint.id} className="px-5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate font-mono text-xs text-ink">
                      {shortUrl(endpoint.url)}
                    </span>
                    <ActiveBadge active={endpoint.active} />
                  </div>
                  <p className="mt-1 truncate text-[11px] text-muted">
                    {endpoint.eventTypes.join(", ")} · added{" "}
                    {formatDateTime(endpoint.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Session: {auth.operator.mode === "local-dev" ? "local development key" : (auth.operator.email ?? auth.operator.uid)}
          {" · "}
          producer scoped by the dashboard session. Counts cover the 100 most recently
          updated deliveries.
        </p>
        {auth.operator.mode === "firebase" ? <SignOutButton /> : null}
      </div>
    </div>
  );
}
