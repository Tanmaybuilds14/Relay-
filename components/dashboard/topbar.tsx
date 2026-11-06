"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  ChevronRight,
  KeyRound,
  LogOut,
  Menu,
  UserRound,
} from "lucide-react";
import { Logo } from "@/components/visuals/logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DashboardNav } from "./nav";

const TITLES: Record<string, string> = {
  dashboard: "Overview",
  deliveries: "Deliveries",
  endpoints: "Endpoints",
  metrics: "Metrics",
  profile: "Profile",
  settings: "API keys",
  docs: "Documentation",
};

function initials(value: string | null): string {
  if (!value) return "R";
  return value
    .split(/[@\s._-]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function Topbar({
  email,
  workspaceName,
  mode,
}: {
  email: string | null;
  workspaceName: string;
  mode: "local-dev" | "firebase";
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const segments = pathname.split("/").filter(Boolean);
  const isDetail = segments.length > 2 && segments[1] === "deliveries";
  const title = isDetail
    ? "Delivery detail"
    : (TITLES[segments[segments.length - 1] ?? "dashboard"] ?? "Overview");

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
    } finally {
      router.replace("/sign-in");
      router.refresh();
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/75 backdrop-blur-xl">
      <div className="flex h-14 items-center justify-between gap-3 px-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-4" />
          </Button>
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="hidden sm:inline">{workspaceName}</span>
            <ChevronRight className="hidden size-3 sm:inline" />
            <span className="truncate text-foreground">{title}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === "local-dev" ? (
            <span className="hidden rounded-full border border-warning/25 bg-warning/10 px-2 py-0.5 text-[9px] text-warning sm:inline">
              local dev
            </span>
          ) : null}
          <Link
            href="/docs"
            className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
          >
            <BookOpen className="size-3.5" />
            Docs
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="grid size-8 place-items-center rounded-full border border-border bg-card text-[10px] font-medium text-foreground transition-colors hover:border-primary/30"
                aria-label="Account menu"
              >
                {initials(email)}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="normal-case tracking-normal">
                <span className="block truncate text-[11px] text-foreground">
                  {email ?? "Local development operator"}
                </span>
                <span className="mt-0.5 block truncate text-[9px] text-muted-foreground">
                  {workspaceName}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/profile">
                  <UserRound /> Profile
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/settings">
                  <KeyRound /> API keys
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/docs">
                  <BookOpen /> Documentation
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  if (!signingOut) void signOut();
                }}
              >
                <LogOut /> {signingOut ? "Signing out…" : "Sign out"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="p-0">
          <SheetHeader>
            <SheetTitle asChild>
              <div>
                <Logo href="/dashboard" compact />
              </div>
            </SheetTitle>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-4 pb-6">
            <DashboardNav onNavigate={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
