import Link from "next/link";
import { cn } from "@/lib/utils";

export function Logo({
  className,
  href = "/",
  compact = false,
}: {
  className?: string;
  href?: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn("group inline-flex items-center gap-2.5", className)}
    >
      <span className="relative grid size-8 place-items-center rounded-lg border border-primary/30 bg-primary/10 text-primary shadow-[0_0_24px_-8px_rgba(255,31,90,0.55)]">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className="size-4"
          aria-hidden
        >
          <path
            d="M5 7.5a3 3 0 1 1 6 0 3 3 0 0 1-6 0Zm8 9a3 3 0 1 1 6 0 3 3 0 0 1-6 0Z"
            fill="currentColor"
            opacity="0.9"
          />
          <path
            d="M11 7.5h3.2a3.3 3.3 0 0 1 3.3 3.3v2.2M13 16.5H9.8a3.3 3.3 0 0 1-3.3-3.3V11"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {compact ? null : (
        <span className="text-[15px] font-semibold tracking-tight text-foreground">
          Relay
          <span className="ml-1 align-super text-[9px] font-medium tracking-normal text-muted-foreground">
            BETA
          </span>
        </span>
      )}
    </Link>
  );
}
