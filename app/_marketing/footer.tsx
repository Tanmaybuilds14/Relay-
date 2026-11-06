import Link from "next/link";
import { Logo } from "@/components/visuals/logo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { label: "Overview", href: "#product" },
      { label: "How it works", href: "#how" },
      { label: "Reliability", href: "#reliability" },
      { label: "Dashboard", href: "/dashboard" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Documentation", href: "/docs" },
      { label: "Ingest API", href: "/docs#ingest" },
      { label: "Signatures", href: "/docs#signatures" },
      { label: "Metrics", href: "/docs#metrics" },
    ],
  },
];

export function MarketingFooter() {
  return (
    <footer className="relative border-t border-border bg-background">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:px-8 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-xs leading-relaxed text-muted-foreground">
            Webhook infrastructure for teams that would rather ship features than
            babysit retries. At-least-once delivery, replayable ledger, zero
            surprises.
          </p>
          <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-border bg-card px-2.5 py-1 text-[10px] text-muted-foreground">
            <span className="relative flex size-1.5">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
              <span className="relative inline-flex size-1.5 rounded-full bg-success" />
            </span>
            All systems operational
          </p>
        </div>

        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
              {column.title}
            </p>
            <ul className="mt-4 space-y-2.5">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link
                    href={link.href}
                    className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-border/70">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-5 py-5 text-[10px] text-muted-foreground sm:px-8">
          <p>© {new Date().getFullYear()} Relay. Built for builders.</p>
          <p className="font-mono">AT-LEAST-ONCE · HMAC-SHA256 · SSRF-GUARDED</p>
        </div>
      </div>
    </footer>
  );
}
