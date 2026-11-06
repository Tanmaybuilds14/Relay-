import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Check,
  Fingerprint,
  KeyRound,
  Radio,
  Repeat2,
  RotateCcw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { Aurora } from "@/components/visuals/aurora";
import { Reveal } from "@/components/visuals/reveal";
import { Button } from "@/components/ui/button";
import { CodeTabs } from "./code-tabs";

const FEATURES = [
  {
    icon: Radio,
    title: "Fan-out that keeps up",
    body: "Publish once. Relay writes the event, fans it out to every matching endpoint in a single transaction, and hands delivery to a dedicated worker pool.",
    className: "md:col-span-2",
    accent: "from-primary/12",
  },
  {
    icon: Repeat2,
    title: "Retries with full jitter",
    body: "Exponential backoff capped at eight attempts, with jitter so a recovering endpoint is not stampeded by its own backlog.",
  },
  {
    icon: RotateCcw,
    title: "Dead-letter replay",
    body: "Every dead delivery stays inspectable and replayable — one at a time or the whole endpoint backlog — without republishing the event.",
  },
  {
    icon: Fingerprint,
    title: "Signatures you can trust",
    body: "HMAC-SHA256 over timestamp and raw body, with a key-overlap window so rotation does not break live receivers.",
    className: "md:col-span-2",
    accent: "from-secondary/12",
  },
  {
    icon: Activity,
    title: "Metrics, not guesswork",
    body: "Delivery outcomes, p50/p95 attempt latency, per-endpoint failure rates and daily volume, scoped to your producer.",
  },
  {
    icon: Zap,
    title: "Idempotent by design",
    body: "Send an Idempotency-Key and a retried publish returns the original event instead of duplicating the fan-out.",
  },
];

const STEPS = [
  {
    number: "01",
    title: "Publish an event",
    body: "One authenticated POST. The event is persisted with its payload and committed to the outbox in the same transaction.",
  },
  {
    number: "02",
    title: "Relay fans it out",
    body: "Matching subscribers become delivery rows. Workers claim them, sign the request and record every attempt.",
  },
  {
    number: "03",
    title: "You see everything",
    body: "Watch success rates, inspect payloads, replay dead letters. The ledger is the source of truth, not a log line.",
  },
];

export function Features() {
  return (
    <section id="product" className="relative scroll-mt-24 border-t border-border/70 py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <Reveal>
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-primary">
            The delivery layer
          </p>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
            <h2 className="max-w-2xl text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
              Everything between{" "}
              <span className="font-serif italic text-primary">“event happened”</span>{" "}
              and “customer knows”.
            </h2>
            <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
              Retries, ordering, signatures, observability and a dead-letter
              queue you can actually use. Built as infrastructure, not a cron
              job with a for-loop.
            </p>
          </div>
        </Reveal>

        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {FEATURES.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <Reveal
                key={feature.title}
                delay={index * 0.05}
                className={feature.className}
              >
                <div className="group relative h-full overflow-hidden rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/25">
                  <div
                    className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${feature.accent ?? "from-transparent"} to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100`}
                  />
                  <div className="relative">
                    <span className="grid size-9 place-items-center rounded-lg border border-border bg-background/60 text-primary">
                      <Icon className="size-4" />
                    </span>
                    <h3 className="mt-4 text-sm font-medium text-foreground">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {feature.body}
                    </p>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="relative scroll-mt-24 border-t border-border/70 py-24">
      <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <Reveal>
          <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-primary">
            Three moves
          </p>
          <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
            Ship the integration in an afternoon.
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
            Relay is deliberately boring at the edges: a REST API, signed HTTP
            deliveries and a console. No SDK to learn, no queue to operate.
          </p>

          <ol className="mt-9 space-y-6">
            {STEPS.map((step) => (
              <li key={step.number} className="flex gap-4">
                <span className="mt-0.5 font-mono text-[11px] text-primary/70">
                  {step.number}
                </span>
                <div>
                  <h3 className="text-sm font-medium text-foreground">
                    {step.title}
                  </h3>
                  <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                    {step.body}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <Button asChild variant="outline" size="sm" className="mt-8">
            <Link href="/docs">
              Full API reference
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="relative">
            <div className="absolute -inset-4 rounded-3xl bg-[radial-gradient(ellipse_at_top,rgba(231,138,83,0.10),transparent_65%)] blur-xl" />
            <div className="relative">
              <CodeTabs />
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Reliability() {
  return (
    <section
      id="reliability"
      className="relative scroll-mt-24 border-t border-border/70 py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-center">
          <Reveal>
            <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-primary">
              Built to be trusted
            </p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
              Security is a delivery feature.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
              A webhook endpoint is an open door into someone else&apos;s
              infrastructure. Relay closes the obvious ones before a request
              leaves the building.
            </p>

            <ul className="mt-7 space-y-3">
              {[
                "SSRF protection resolves and rejects private, loopback and link-local targets before delivery.",
                "Endpoint secrets are encrypted at rest with AES-256-GCM; only the signature worker decrypts them.",
                "Rotation keeps the previous secret valid for a short overlap, so receivers can roll keys safely.",
                "Producer scoping is enforced in SQL on every route — no cross-tenant ids from the client.",
              ].map((item) => (
                <li key={item} className="flex gap-2.5 text-xs leading-relaxed text-muted-foreground">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-success" />
                  {item}
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="flex items-center gap-2 text-[11px] text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-success" />
                  request pipeline
                </span>
                <span className="rounded-full border border-success/25 bg-success/10 px-2 py-0.5 text-[9px] text-success">
                  guarded
                </span>
              </div>
              <div className="space-y-3 p-4">
                {[
                  { icon: KeyRound, label: "Authenticate producer", meta: "HMAC key hash" },
                  { icon: Fingerprint, label: "Sign delivery", meta: "sha256 · timestamp" },
                  { icon: ShieldCheck, label: "Validate target", meta: "public address only" },
                  { icon: Radio, label: "Deliver with retries", meta: "8 attempts · jitter" },
                ].map((row, index) => {
                  const Icon = row.icon;
                  return (
                    <div
                      key={row.label}
                      className="flex items-center gap-3 rounded-lg border border-border/70 bg-background/40 px-3 py-2.5"
                    >
                      <span className="grid size-7 place-items-center rounded-md bg-muted text-muted-foreground">
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] text-foreground">{row.label}</p>
                        <p className="font-mono text-[9px] text-muted-foreground">
                          {row.meta}
                        </p>
                      </div>
                      <span className="font-mono text-[9px] text-success">
                        0{index + 1}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section className="relative overflow-hidden border-t border-border/70 py-24">
      <Aurora />
      <div className="relative mx-auto max-w-3xl px-5 text-center sm:px-8">
        <Reveal>
          <h2 className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-5xl">
            Stop losing events in{" "}
            <span className="font-serif italic text-gradient-warm">the gaps</span>.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Create a workspace, publish your first event, and watch every
            attempt land in the ledger. It takes about four minutes.
          </p>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="group glow-primary w-full sm:w-auto">
              <Link href="/sign-up">
                Create your workspace
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="w-full sm:w-auto">
              <Link href="/sign-in">I already have an account</Link>
            </Button>
          </div>
          <p className="mt-4 font-mono text-[10px] text-muted-foreground/70">
            SELF-SERVE · NO SALES CALL · CANCEL WHENEVER
          </p>
        </Reveal>
      </div>
    </section>
  );
}
