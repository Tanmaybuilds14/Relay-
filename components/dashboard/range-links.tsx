import Link from "next/link";
import { cn } from "@/lib/utils";

const RANGES = [7, 14, 30];

export function RangeLinks({ days }: { days: number }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-1">
      {RANGES.map((range) => (
        <Link
          key={range}
          href={`/dashboard/metrics?days=${range}`}
          className={cn(
            "rounded-md px-2.5 py-1 text-[11px] transition-colors",
            range === days
              ? "bg-card text-foreground"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {range}d
        </Link>
      ))}
    </div>
  );
}
