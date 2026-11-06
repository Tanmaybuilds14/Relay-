"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  KeyRound,
  LayoutDashboard,
  Send,
  UserRound,
  Webhook,
} from "lucide-react";
import { cn } from "@/lib/utils";

const GROUPS = [
  {
    label: "Operate",
    links: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/dashboard/deliveries", label: "Deliveries", icon: Send },
      { href: "/dashboard/endpoints", label: "Endpoints", icon: Webhook },
      { href: "/dashboard/metrics", label: "Metrics", icon: Activity },
    ],
  },
  {
    label: "Workspace",
    links: [
      { href: "/dashboard/profile", label: "Profile", icon: UserRound },
      { href: "/dashboard/settings", label: "API keys", icon: KeyRound },
      { href: "/docs", label: "Documentation", icon: BookOpen },
    ],
  },
];

export function DashboardNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-6">
      {GROUPS.map((group) => (
        <div key={group.label}>
          <p className="px-3 text-[9px] font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
            {group.label}
          </p>
          <ul className="mt-2 space-y-0.5">
            {group.links.map((link) => {
              const Icon = link.icon;
              const active =
                link.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname === link.href ||
                    pathname.startsWith(`${link.href}/`);
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    onClick={onNavigate}
                    className={cn(
                      "group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors",
                      active
                        ? "bg-primary/[0.08] text-foreground"
                        : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    {active ? (
                      <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-primary" />
                    ) : null}
                    <Icon
                      className={cn(
                        "size-4",
                        active ? "text-primary" : "text-muted-foreground/70",
                      )}
                    />
                    {link.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
