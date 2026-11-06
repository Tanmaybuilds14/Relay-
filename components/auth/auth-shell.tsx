import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, ShieldCheck } from "lucide-react";
import { Aurora } from "@/components/visuals/aurora";
import { CountUp } from "@/components/visuals/count-up";
import { Logo } from "@/components/visuals/logo";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="relative grid min-h-screen lg:grid-cols-[1.02fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-[#0f0e10] p-10 lg:flex xl:p-14">
        <Aurora className="opacity-90" />
        <div className="bg-grid pointer-events-none absolute inset-0 opacity-40" />

        <div className="relative">
          <Logo />
        </div>

        <div className="relative max-w-md">
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-primary">
            The delivery ledger
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-balance xl:text-4xl">
            Every attempt,{" "}
            <span className="font-serif italic text-gradient-warm">
              accounted for.
            </span>
          </h2>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            One workspace gives you the ingest API, signed deliveries, retries,
            dead-letter replay and the metrics to prove it all happened.
          </p>

          <ul className="mt-7 space-y-2.5">
            {[
              "At-least-once delivery with jittered backoff",
              "HMAC-SHA256 signatures with key rotation",
              "Replay any dead delivery, individually or in bulk",
            ].map((item) => (
              <li key={item} className="flex gap-2.5 text-xs text-muted-foreground">
                <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-9 grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border">
            {[
              { value: 99.99, decimals: 2, suffix: "%", label: "success" },
              { value: 38, decimals: 0, suffix: "ms", label: "p50" },
              { value: 8, decimals: 0, suffix: "×", label: "retries" },
            ].map((stat) => (
              <div key={stat.label} className="bg-card/80 px-3 py-3 text-center">
                <p className="font-mono text-lg text-foreground">
                  <CountUp
                    value={stat.value}
                    decimals={stat.decimals}
                    suffix={stat.suffix}
                  />
                </p>
                <p className="mt-0.5 text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                  {stat.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="relative flex items-center justify-between text-[10px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-success" />
            Producer-scoped by design
          </span>
          <Link href="/docs" className="inline-flex items-center gap-1 hover:text-foreground">
            Documentation <ArrowUpRight className="size-3" />
          </Link>
        </div>
      </aside>

      <main className="relative flex min-h-screen items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-foreground">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {subtitle}
          </p>
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-6">{footer}</div> : null}
          <p className="mt-10 text-[10px] leading-relaxed text-muted-foreground/70">
            By continuing you agree to Relay&apos;s acceptable use policy. Your
            producer API key is generated server-side and never stored in the
            browser.
          </p>
        </div>
      </main>
    </div>
  );
}
