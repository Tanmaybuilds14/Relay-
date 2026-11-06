import Link from "next/link";
import type { Delivery } from "@/lib/api";
import { EmptyState, StatusBadge, formatDateTime, shortUrl } from "./ui";

export function DeliveryTable({ deliveries }: { deliveries: Delivery[] }) {
  if (deliveries.length === 0) {
    return (
      <EmptyState
        title="No deliveries yet"
        description="Publish an event once an endpoint is subscribed and it will appear here with every attempt."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wider text-muted">
          <tr>
            <th className="px-5 py-3 font-medium">Status</th>
            <th className="px-5 py-3 font-medium">Event</th>
            <th className="px-5 py-3 font-medium">Endpoint</th>
            <th className="px-5 py-3 font-medium">Attempt</th>
            <th className="px-5 py-3 font-medium">Updated</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {deliveries.map((delivery) => (
            <tr key={delivery.id} className="transition-colors hover:bg-raised/60">
              <td className="px-5 py-3">
                <StatusBadge status={delivery.status} />
              </td>
              <td className="px-5 py-3">
                <Link
                  href={`/deliveries/${delivery.id}`}
                  className="font-mono text-xs text-brand hover:underline"
                >
                  {delivery.eventType}
                </Link>
                <p className="mt-0.5 font-mono text-[11px] text-muted">
                  {delivery.eventId.slice(0, 8)}
                </p>
              </td>
              <td className="px-5 py-3 font-mono text-xs text-muted">
                {shortUrl(delivery.endpointUrl)}
              </td>
              <td className="px-5 py-3 font-mono text-xs text-muted">
                {delivery.attempt}
              </td>
              <td className="px-5 py-3 text-xs text-muted">
                {formatDateTime(delivery.updatedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
