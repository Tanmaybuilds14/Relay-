import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ApiError,
  getDelivery,
  type DeliveryDetail as DeliveryDetailData,
} from "@/lib/api";
import { getAuthState } from "@/lib/auth";
import { ReplayButton } from "../../components/replay-button";
import {
  ApiErrorPanel,
  AuthSetupPanel,
  Card,
  PageHeader,
  Skeleton,
  StatusBadge,
  formatDateTime,
  shortUrl,
} from "../../components/ui";

export default function DeliveryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="space-y-8">
      <Suspense fallback={<Skeleton rows={6} />}>
        <DeliveryDetail params={params} />
      </Suspense>
    </div>
  );
}

async function DeliveryDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthSetupPanel state={auth} />;
  }

  const { id } = await params;

  let detail: DeliveryDetailData;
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
  const statusCodeClass = (statusCode: number | null) => {
    if (statusCode === null) return "text-rose-300";
    if (statusCode >= 200 && statusCode < 300) return "text-emerald-300";
    if (statusCode >= 500) return "text-rose-300";
    if (statusCode >= 400) return "text-amber-300";
    return "text-ink";
  };

  return (
    <div className="space-y-6">
      <Link
        href="/deliveries"
        className="text-xs text-brand transition-colors hover:underline"
      >
        ← Back to deliveries
      </Link>

      <PageHeader
        eyebrow={event.type}
        title={shortUrl(delivery.endpointUrl)}
        description={`Event ${event.id}`}
        actions={<StatusBadge status={delivery.status} />}
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-muted">Attempts</p>
          <p className="mt-1 font-mono text-lg">{attempts.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-muted">
            Delivery attempt
          </p>
          <p className="mt-1 font-mono text-lg">{delivery.attempt}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-xs uppercase tracking-wider text-muted">Updated</p>
          <p className="mt-1 text-sm">{formatDateTime(delivery.updatedAt)}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card
          title="Event payload"
          description={`Created ${formatDateTime(event.createdAt)}`}
          className="lg:col-span-2"
        >
          <pre className="max-h-[420px] overflow-auto px-5 py-4 font-mono text-xs leading-relaxed text-muted">
            {JSON.stringify(event.payload, null, 2)}
          </pre>
        </Card>

        <Card
          title="Attempts"
          description="Newest first. A replay starts a new sequence after the old attempts."
          className="lg:col-span-3"
        >
          {attempts.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-muted">
              No attempts recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-muted">
                  <tr>
                    <th className="px-5 py-3 font-medium">#</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium">Latency</th>
                    <th className="px-5 py-3 font-medium">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {attempts.map((attempt) => (
                    <tr key={`${attempt.number}-${attempt.createdAt}`}>
                      <td className="px-5 py-3 font-mono text-xs text-muted">
                        {attempt.number}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`font-mono text-xs ${statusCodeClass(
                            attempt.statusCode,
                          )}`}
                        >
                          {attempt.statusCode ?? "network error"}
                        </span>
                        {attempt.error ? (
                          <p className="mt-1 max-w-[260px] truncate text-[11px] text-muted">
                            {attempt.error}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-muted">
                        {attempt.latencyMs} ms
                      </td>
                      <td className="px-5 py-3 text-xs text-muted">
                        {formatDateTime(attempt.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {delivery.status === "dead" ? (
        <Card
          title="Replay from the dead-letter queue"
          description="Requeues this delivery with a fresh attempt sequence against the endpoint as it is configured now."
        >
          <div className="px-5 py-4">
            <ReplayButton deliveryId={delivery.id} />
          </div>
        </Card>
      ) : null}
    </div>
  );
}
