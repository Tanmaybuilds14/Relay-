import type { ComponentType, ReactNode } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Inbox } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CountUp } from "@/components/visuals/count-up";
import { cn } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow ? (
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-1.5 text-xl font-semibold tracking-[-0.025em] text-foreground sm:text-2xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </div>
  );
}

type Tone = "default" | "success" | "warning" | "danger" | "info";

const TONE_TEXT: Record<Tone, string> = {
  default: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  danger: "text-destructive",
  info: "text-info",
};

const TONE_ICON: Record<Tone, string> = {
  default: "border-border bg-muted text-muted-foreground",
  success: "border-success/20 bg-success/10 text-success",
  warning: "border-warning/20 bg-warning/10 text-warning",
  danger: "border-destructive/20 bg-destructive/10 text-destructive",
  info: "border-info/20 bg-info/10 text-info",
};

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  decimals = 0,
  suffix = "",
  href,
}: {
  label: string;
  value: number;
  hint?: string;
  icon?: ComponentType<{ className?: string }>;
  tone?: Tone;
  decimals?: number;
  suffix?: string;
  href?: string;
}) {
  const body = (
    <Card className="group relative h-full overflow-hidden transition-colors hover:border-border/90">
      <CardContent className="relative flex h-full flex-col justify-between gap-4 px-4 py-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            {label}
          </p>
          {Icon ? (
            <span
              className={cn(
                "grid size-7 place-items-center rounded-md border",
                TONE_ICON[tone],
              )}
            >
              <Icon className="size-3.5" />
            </span>
          ) : null}
        </div>
        <div>
          <p
            className={cn(
              "font-mono text-2xl leading-none tracking-tight",
              TONE_TEXT[tone],
            )}
          >
            <CountUp value={value} decimals={decimals} suffix={suffix} />
          </p>
          <p className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground">
            {hint}
            {href ? (
              <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
            ) : null}
          </p>
        </div>
      </CardContent>
    </Card>
  );

  return href ? <Link href={href}>{body}</Link> : body;
}

export function StatusBadge({ status }: { status: string }) {
  if (status === "succeeded") {
    return <Badge variant="success">succeeded</Badge>;
  }
  if (status === "dead") {
    return <Badge variant="danger">dead</Badge>;
  }
  if (status === "pending") {
    return <Badge variant="warning">pending</Badge>;
  }
  return <Badge variant="outline">{status}</Badge>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? (
    <Badge variant="success">
      <span className="size-1 rounded-full bg-success" />
      active
    </Badge>
  ) : (
    <Badge variant="outline">
      <span className="size-1 rounded-full bg-muted-foreground" />
      paused
    </Badge>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-10 place-items-center rounded-full border border-border bg-muted text-muted-foreground">
        <Inbox className="size-4" />
      </span>
      <p className="mt-4 text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ApiErrorPanel({ message }: { message: string }) {
  return (
    <Card className="border-destructive/25">
      <CardContent className="flex flex-col gap-3 px-5 py-5">
        <div className="flex items-center gap-2 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4" />
          Could not reach the Relay API
        </div>
        <p className="font-mono text-[11px] leading-relaxed text-muted-foreground">
          {message}
        </p>
        <p className="text-xs text-muted-foreground">
          Start it with <span className="font-mono text-foreground">pnpm dev:api</span>{" "}
          and confirm <span className="font-mono text-foreground">RELAY_API_URL</span>{" "}
          points at the running server.
        </p>
        <Button asChild size="sm" variant="outline" className="w-fit">
          <Link href="/docs#quickstart">Troubleshooting docs</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
