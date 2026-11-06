import Link from "next/link";
import type { Delivery } from "@/lib/api";
import { formatDateTime, shortUrl } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState, StatusBadge } from "./ui";

export function DeliveryTable({
  deliveries,
  emptyAction,
}: {
  deliveries: Delivery[];
  emptyAction?: React.ReactNode;
}) {
  if (deliveries.length === 0) {
    return (
      <EmptyState
        title="No deliveries in this view"
        description="Publish an event to a subscribed endpoint and every attempt will land here with its status code, latency and error."
        action={emptyAction}
      />
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Status</TableHead>
          <TableHead>Event</TableHead>
          <TableHead className="hidden md:table-cell">Endpoint</TableHead>
          <TableHead className="text-right">Attempt</TableHead>
          <TableHead className="hidden sm:table-cell">Updated</TableHead>
          <TableHead className="w-8" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {deliveries.map((delivery) => (
          <TableRow key={delivery.id} className="group">
            <TableCell>
              <StatusBadge status={delivery.status} />
            </TableCell>
            <TableCell>
              <Link
                href={`/dashboard/deliveries/${delivery.id}`}
                className="font-mono text-xs text-foreground transition-colors hover:text-primary"
              >
                {delivery.eventType}
              </Link>
              <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                {delivery.eventId.slice(0, 8)}
              </p>
            </TableCell>
            <TableCell className="hidden max-w-[220px] md:table-cell">
              <span className="block truncate font-mono text-[11px] text-muted-foreground">
                {shortUrl(delivery.endpointUrl)}
              </span>
            </TableCell>
            <TableCell className="text-right font-mono text-[11px] text-muted-foreground">
              {delivery.attempt}
            </TableCell>
            <TableCell className="hidden text-[11px] whitespace-nowrap text-muted-foreground sm:table-cell">
              {formatDateTime(delivery.updatedAt)}
            </TableCell>
            <TableCell>
              <Link
                href={`/dashboard/deliveries/${delivery.id}`}
                className="text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:text-primary"
              >
                open
              </Link>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
