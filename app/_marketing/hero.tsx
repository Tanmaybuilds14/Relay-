import Link from "next/link";
import { ArrowRight, PlayCircle, ShieldCheck } from "lucide-react";
import { AnimatedHeadline } from "@/components/visuals/animated-headline";
import { Aurora } from "@/components/visuals/aurora";
import { CountUp } from "@/components/visuals/count-up";
import { DeliveryStream } from "@/components/visuals/delivery-stream";
import { Magnetic } from "@/components/visuals/magnetic";
import { Reveal } from "@/components/visuals/reveal";
import { Spotlight } from "@/components/visuals/spotlight";
import { TiltCard } from "@/components/visuals/tilt-card";
import { Button } from "@/components/ui/button";

const STATS = [
  { value: 99.99, decimals: 2, suffix: "%", label: "delivered, not dropped" },
  { value: 38, decimals: 0, suffix: "ms", label: "p50 fan-out latency" },
  { value: 8, decimals: 0, suffix: "×", label: "retries with full jitter" },
  { value: 90, decimals: 0, suffix: "d", label: "replayable ledger" },
];

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden pt-32 pb-16 sm:pt-40">
      <Aurora />
      <div className="bg-grid mask-fade-b pointer-events-none absolute inset-0 opacity-50" />
      <Spotlight />
      <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
        <div className="text-center">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/[0.07] px-3 py-1 text-[11px] text-primary">
              <ShieldCheck className="size-3.5" />
              At-least-once delivery · HMAC-signed · SSRF-guarded
            </span>
          </Reveal>

          <AnimatedHeadline
            className="mx-auto mt-7 max-w-4xl text-[2.65rem] font-semibold leading-[1.04] tracking-[-0.045em] sm:text-6xl lg:text-[4.6rem]"
            words={[
              { text: "Webhooks" },
              { text: "that" },
              { text: "never", accent: true },
              { text: "quietly", accent: true },
              { text: "fail.", accent: true },
            ]}
          />

          <Reveal delay={0.18}>
            <p className="mx-auto mt-6 max-w-2xl text-pretty text-sm leading-relaxed text-muted-foreground sm:text-base">
              Relay ingests your events, fans them out to every subscribed
              endpoint, retries with jittered backoff, and keeps a replayable
              ledger of every attempt. So the only thing your team has to
              deliver is the product.
            </p>
          </Reveal>

          <Reveal delay={0.28}>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Magnetic>
                <Button asChild size="lg" className="group glow-primary w-full sm:w-auto">
                  <Link href="/sign-up">
                    Start delivering
                    <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </Button>
              </Magnetic>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full border-border/80 bg-card/40 sm:w-auto"
              >
                <Link href="/docs">
                  <PlayCircle className="size-4" />
                  Read the docs
                </Link>
              </Button>
            </div>
          </Reveal>

          <Reveal delay={0.36}>
            <p className="mt-4 font-mono text-[10px] tracking-wide text-muted-foreground/70">
              No credit card. First 10,000 events every month are on us.
            </p>
          </Reveal>
        </div>

        <Reveal delay={0.42} className="mt-16 sm:mt-20">
          <div className="relative mx-auto max-w-4xl">
            <div className="absolute -inset-x-10 -top-8 h-40 bg-[radial-gradient(ellipse_at_center,rgba(231,138,83,0.16),transparent_70%)] blur-2xl" />
            <TiltCard className="relative">
              <DeliveryStream />
            </TiltCard>

            <div className="pointer-events-none absolute -left-6 top-16 hidden animate-float-slow items-center gap-2 rounded-lg border border-border bg-card/90 px-3 py-2 shadow-xl backdrop-blur lg:flex">
              <span className="grid size-6 place-items-center rounded-md bg-success/10 text-success">
                <ShieldCheck className="size-3.5" />
              </span>
              <span className="text-[10px] text-muted-foreground">
                signature <span className="text-success">verified</span>
              </span>
            </div>

            <div className="pointer-events-none absolute -right-8 bottom-24 hidden animate-float-slow items-center gap-2 rounded-lg border border-border bg-card/90 px-3 py-2 shadow-xl backdrop-blur [animation-delay:-3s] lg:flex">
              <span className="font-mono text-[10px] text-warning">
                retry in 4.2s
              </span>
              <span className="h-1 w-16 overflow-hidden rounded-full bg-muted">
                <span className="block h-full w-2/3 rounded-full bg-warning/70" />
              </span>
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.3}>
          <dl className="mx-auto mt-14 grid max-w-4xl grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4">
            {STATS.map((stat) => (
              <div key={stat.label} className="bg-card/80 px-4 py-4 text-center">
                <dt className="sr-only">{stat.label}</dt>
                <dd className="font-mono text-xl text-foreground sm:text-2xl">
                  <CountUp
                    value={stat.value}
                    decimals={stat.decimals}
                    suffix={stat.suffix}
                  />
                </dd>
                <dd className="mt-1 text-[10px] leading-tight text-muted-foreground">
                  {stat.label}
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  );
}
