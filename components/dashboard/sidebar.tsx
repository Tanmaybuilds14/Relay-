import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { Logo } from "@/components/visuals/logo";
import { DashboardNav } from "./nav";

export function Sidebar({
  workspaceName,
  producerId,
}: {
  workspaceName: string;
  producerId: string;
}) {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-border bg-[#100f11] px-4 py-5 lg:flex">
      <div className="px-2">
        <Logo href="/dashboard" />
      </div>

      <div className="mt-6 rounded-lg border border-border bg-card/60 p-3">
        <p className="truncate text-xs font-medium text-foreground">
          {workspaceName}
        </p>
        <p className="mt-0.5 font-mono text-[9px] text-muted-foreground">
          producer {producerId.slice(0, 8)}
        </p>
        <span className="mt-2 inline-flex items-center gap-1 rounded-full border border-success/25 bg-success/10 px-1.5 py-0.5 text-[9px] text-success">
          <span className="size-1 rounded-full bg-success" />
          live
        </span>
      </div>

      <div className="mt-6 flex-1 overflow-y-auto">
        <DashboardNav />
      </div>

      <div className="mt-4 rounded-lg border border-primary/20 bg-gradient-to-b from-primary/[0.08] to-transparent p-3">
        <Sparkles className="size-3.5 text-primary" />
        <p className="mt-2 text-[11px] font-medium text-foreground">
          Start with the quickstart
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
          Publish an event with curl and watch the ledger fill up.
        </p>
        <Link
          href="/docs#quickstart"
          className="mt-2.5 inline-flex items-center gap-1 text-[10px] text-primary hover:underline"
        >
          Read docs <ArrowUpRight className="size-3" />
        </Link>
      </div>

      <p className="mt-4 px-2 font-mono text-[9px] text-muted-foreground/50">
        relay v2026.11 · at-least-once
      </p>
    </aside>
  );
}
