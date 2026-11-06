"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Check, Clock, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";

type RowState = "succeeded" | "retrying" | "dead" | "queued";

const ROWS: {
  event: string;
  endpoint: string;
  state: RowState;
  code: string;
  latency: string;
  attempt: string;
}[] = [
  {
    event: "order.created",
    endpoint: "api.acme.dev/hooks",
    state: "succeeded",
    code: "201",
    latency: "84ms",
    attempt: "1/8",
  },
  {
    event: "invoice.paid",
    endpoint: "hooks.ledger.io/relay",
    state: "retrying",
    code: "503",
    latency: "1.2s",
    attempt: "3/8",
  },
  {
    event: "user.deleted",
    endpoint: "events.northwind.com",
    state: "succeeded",
    code: "200",
    latency: "131ms",
    attempt: "1/8",
  },
  {
    event: "subscription.updated",
    endpoint: "api.bright.dev/wh",
    state: "dead",
    code: "410",
    latency: "2.4s",
    attempt: "8/8",
  },
  {
    event: "payment.failed",
    endpoint: "hooks.ledger.io/relay",
    state: "queued",
    code: "—",
    latency: "—",
    attempt: "0/8",
  },
];

const STYLES: Record<
  RowState,
  { label: string; className: string; icon: typeof Check }
> = {
  succeeded: {
    label: "Succeeded",
    className: "border-success/25 bg-success/10 text-success",
    icon: Check,
  },
  retrying: {
    label: "Retrying",
    className: "border-warning/25 bg-warning/10 text-warning",
    icon: RotateCcw,
  },
  dead: {
    label: "Dead",
    className: "border-destructive/30 bg-destructive/10 text-destructive",
    icon: X,
  },
  queued: {
    label: "Queued",
    className: "border-border bg-muted text-muted-foreground",
    icon: Clock,
  },
};

export function DeliveryStream() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState(1);

  useEffect(() => {
    if (reduce) return;
    const timer = window.setInterval(() => {
      setActive((current) => (current + 1) % ROWS.length);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [reduce]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border bg-card/90 shadow-[0_40px_140px_-60px_rgba(231,138,83,0.55)] backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-[#3a3436]" />
          <span className="size-2.5 rounded-full bg-[#4a3a30]" />
          <span className="size-2.5 rounded-full bg-primary/70" />
          <span className="ml-3 font-mono text-[11px] text-muted-foreground">
            relay / live deliveries
          </span>
        </div>
        <span className="flex items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[10px] font-medium text-success">
          <span className="relative flex size-1.5">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
            <span className="relative inline-flex size-1.5 rounded-full bg-success" />
          </span>
          streaming
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto] gap-3 border-b border-border/70 px-5 py-3 text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:grid-cols-[1.4fr_1fr_auto_auto_auto]">
        <span>Event</span>
        <span className="hidden sm:block">Endpoint</span>
        <span>Status</span>
        <span className="hidden sm:block">Code</span>
        <span className="text-right">Attempt</span>
      </div>

      <div className="divide-y divide-border/60">
        {ROWS.map((row, index) => {
          const style = STYLES[row.state];
          const Icon = style.icon;
          // Structural state must match the server render; reduced motion only
          // disables the interval, not whether the marker exists.
          const isActive = index === active;
          return (
            <motion.div
              key={row.event}
              animate={
                isActive
                  ? { backgroundColor: "rgba(231,138,83,0.06)" }
                  : { backgroundColor: "rgba(0,0,0,0)" }
              }
              transition={{ duration: 0.6 }}
              className="relative grid grid-cols-[1fr_auto] items-center gap-3 px-5 py-3.5 sm:grid-cols-[1.4fr_1fr_auto_auto_auto]"
            >
              {isActive ? (
                <motion.span
                  layoutId="stream-active"
                  className="absolute inset-y-0 left-0 w-px bg-primary"
                  transition={{ type: "spring", stiffness: 260, damping: 28 }}
                />
              ) : null}
              <div className="min-w-0">
                <p className="truncate font-mono text-xs text-foreground">
                  {row.event}
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground sm:hidden">
                  {row.endpoint}
                </p>
              </div>
              <span className="hidden truncate font-mono text-[11px] text-muted-foreground sm:block">
                {row.endpoint}
              </span>
              <span
                className={cn(
                  "inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium",
                  style.className,
                )}
              >
                <Icon className="size-2.5" />
                {style.label}
              </span>
              <span className="hidden font-mono text-[11px] text-muted-foreground sm:block">
                {row.code}
              </span>
              <span className="text-right font-mono text-[10px] text-muted-foreground">
                {row.attempt}
              </span>
            </motion.div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/30 px-5 py-3">
        <span className="font-mono text-[10px] text-muted-foreground">
          POST /v1/events · 202 accepted · 5 subscribers
        </span>
        <span className="inline-flex items-center gap-1 text-[10px] text-primary">
          Open delivery <ArrowUpRight className="size-3" />
        </span>
      </div>
    </div>
  );
}
