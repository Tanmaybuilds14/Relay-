import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, BookOpen, ShieldCheck } from "lucide-react";
import { MarketingFooter } from "@/app/_marketing/footer";
import { MarketingNav } from "@/app/_marketing/nav";
import { CodeBlock } from "@/components/docs/code-block";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Documentation",
  description:
    "Relay API reference: ingest events, subscribe endpoints, verify signatures, replay dead deliveries and read metrics.",
};

const SECTIONS = [
  { id: "quickstart", label: "Quickstart" },
  { id: "authentication", label: "Authentication" },
  { id: "ingest", label: "Ingest events" },
  { id: "endpoints", label: "Endpoints" },
  { id: "deliveries", label: "Deliveries" },
  { id: "retries", label: "Retries & DLQ" },
  { id: "signatures", label: "Signatures" },
  { id: "metrics", label: "Metrics" },
  { id: "errors", label: "Errors" },
];

const QUICKSTART_SHELL = `export RELAY_API_URL="http://127.0.0.1:3000"
export RELAY_API_KEY="rk_live_..."

curl -X POST "$RELAY_API_URL/v1/events" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "type": "order.created",
    "payload": { "id": "ord_1042", "total": 12900 }
  }'

# 202 Accepted
# { "id": "evt_01J9..." }`;

const AUTH_SHELL = `# every /v1 request is producer-scoped by the bearer key
curl "$RELAY_API_URL/v1/endpoints" \\
  -H "Authorization: Bearer $RELAY_API_KEY"`;

const INGEST_SHELL = `curl -X POST "$RELAY_API_URL/v1/events" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order_1042" \\
  -d '{
    "type": "order.created",
    "payload": { "id": "ord_1042", "total": 12900 }
  }'`;

const ENDPOINT_CREATE_SHELL = `curl -X POST "$RELAY_API_URL/v1/endpoints" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://api.acme.dev/hooks",
    "eventTypes": ["order.created", "invoice.paid"]
  }'

# 201 Created
# {
#   "endpoint": { "id": "…", "url": "…", "active": true, … },
#   "secret": "whsec_…"   <- shown once
# }`;

const ENDPOINT_PATCH_SHELL = `curl -X PATCH "$RELAY_API_URL/v1/endpoints/$ENDPOINT_ID" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{ "active": false }'

curl -X POST "$RELAY_API_URL/v1/endpoints/$ENDPOINT_ID/rotate-secret" \\
  -H "Authorization: Bearer $RELAY_API_KEY"

curl -X POST "$RELAY_API_URL/v1/endpoints/$ENDPOINT_ID/replay-dead" \\
  -H "Authorization: Bearer $RELAY_API_KEY"`;

const VERIFY_TS = `import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyRelaySignature(rawBody: string, headers: Headers) {
  const id = headers.get("webhook-id") ?? "";
  const timestamp = headers.get("webhook-timestamp") ?? "";
  const header = headers.get("webhook-signature") ?? "";

  // Reject stale deliveries (allow a few minutes of clock skew).
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
    return false;
  }

  const expected = \`v1,\${createHmac("sha256", process.env.RELAY_ENDPOINT_SECRET!)
    .update(\`\${id}.\${timestamp}.\${rawBody}\`)
    .digest("base64")}\`;

  // Rotation emits multiple space-separated candidates; any match is valid.
  return header.split(" ").some((candidate) => {
    const a = Buffer.from(candidate);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}`;

const METRICS_SHELL = `curl "$RELAY_API_URL/v1/metrics?days=7" \\
  -H "Authorization: Bearer $RELAY_API_KEY"`;

const METRICS_JSON = `{
  "range": { "days": 7, "from": "2026-10-30", "to": "2026-11-06" },
  "totals": {
    "events": 12840,
    "deliveries": 24310,
    "succeeded": 24102,
    "dead": 18,
    "pending": 190,
    "successRate": 99.9,
    "attempts": 25104,
    "p50LatencyMs": 38,
    "p95LatencyMs": 412,
    "avgLatencyMs": 96,
    "endpoints": 6,
    "activeEndpoints": 5
  },
  "series": [
    { "date": "2026-10-30", "events": 1740, "deliveries": 3300,
      "succeeded": 3260, "dead": 2, "pending": 38 }
  ],
  "topFailingEndpoints": [
    { "id": "…", "url": "https://api.bright.dev/wh",
      "dead": 11, "total": 420, "failureRate": 2.6 }
  ]
}`;

const HEADERS_TS = `{
  "content-type": "application/json",
  "webhook-id": "6f3a…",          // event id
  "webhook-timestamp": "1762459200", // unix seconds
  "webhook-signature": "v1,8fA…",  // HMAC-SHA256, base64
  "user-agent": "Relay/1.0"
}`;

const ERRORS = [
  { status: "400", meaning: "Invalid body, query or URL. The message names the field." },
  { status: "401", meaning: "Missing, malformed or rotated API key." },
  { status: "404", meaning: "The resource does not exist inside this producer." },
  { status: "409", meaning: "The delivery is not dead, so it cannot be replayed." },
  { status: "413", meaning: "Request body exceeds 256 KB." },
  { status: "429", meaning: "Producer rate limit reached. Back off and retry." },
  { status: "500", meaning: "Unexpected server error. Safe to retry ingest with the same idempotency key." },
];

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2
      id={id}
      className="scroll-mt-24 text-xl font-semibold tracking-[-0.02em] text-foreground"
    >
      {children}
    </h2>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{children}</p>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded border border-border bg-muted/60 px-1 py-0.5 font-mono text-[11px] text-foreground">
      {children}
    </code>
  );
}

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-background">
      <MarketingNav />
      <main className="mx-auto max-w-6xl px-5 pt-28 pb-24 sm:px-8">
        <div className="grid gap-10 lg:grid-cols-[190px_minmax(0,1fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <p className="text-[9px] font-medium uppercase tracking-[0.2em] text-muted-foreground/60">
                Reference
              </p>
              <nav className="mt-3 space-y-0.5">
                {SECTIONS.map((section) => (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    className="block rounded-md px-2 py-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground"
                  >
                    {section.label}
                  </a>
                ))}
              </nav>
              <div className="mt-6 rounded-lg border border-border bg-card p-3">
                <BookOpen className="size-3.5 text-primary" />
                <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                  Running locally? The same reference applies to{" "}
                  <span className="font-mono text-foreground">:3000</span>.
                </p>
              </div>
            </div>
          </aside>

          <article className="min-w-0 max-w-3xl">
            <header className="border-b border-border pb-8">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="primary">API v1</Badge>
                <Badge variant="outline" className="font-mono">
                  2026-11-01
                </Badge>
                <Badge variant="secondary">at-least-once</Badge>
              </div>
              <h1 className="mt-4 text-3xl font-semibold tracking-[-0.035em] text-foreground sm:text-4xl">
                Relay API
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                Ingest events, subscribe HTTPS endpoints, verify signed
                deliveries and replay anything that did not land. Every route is
                scoped to the producer that owns the bearer key.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <a href="#quickstart">Quickstart</a>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/dashboard">
                    Open console <ArrowUpRight className="size-3.5" />
                  </Link>
                </Button>
              </div>
            </header>

            <div className="space-y-12 pt-10">
              <section>
                <H2 id="quickstart">Quickstart</H2>
                <P>
                  Create a workspace in the console, open{" "}
                  <Link href="/dashboard/settings" className="text-primary hover:underline">
                    API keys
                  </Link>{" "}
                  and copy the producer key into your server environment. Never
                  ship it to a browser.
                </P>
                <CodeBlock code={QUICKSTART_SHELL} title="quickstart.sh" className="mt-4" />
                <P>
                  The API answers <Code>202 Accepted</Code> once the event and its
                  outbox row are committed. Fan-out happens asynchronously; the
                  event id is stable and can be used to look up deliveries.
                </P>
              </section>

              <section>
                <H2 id="authentication">Authentication</H2>
                <P>
                  Send the producer key as a bearer token. Relay hashes the
                  presented key with the deployment pepper and matches it against
                  exactly one producer; there is no producer id in the path or
                  body to spoof.
                </P>
                <CodeBlock code={AUTH_SHELL} title="auth.sh" className="mt-4" />
                <P>
                  Rotating the key in{" "}
                  <Link href="/dashboard/settings" className="text-primary hover:underline">
                    Settings
                  </Link>{" "}
                  invalidates the old value immediately. The dashboard stores the
                  current key encrypted so it can make server-side calls; it never
                  exposes a plaintext key to the browser.
                </P>
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-primary/20 bg-primary/[0.05] px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
                  <p>
                    Dashboard sessions are separate: a verified Firebase ID token
                    in an HttpOnly cookie maps a uid to a producer through{" "}
                    <Code>producer_users</Code>.
                  </p>
                </div>
              </section>

              <section>
                <H2 id="ingest">Ingest events</H2>
                <P>
                  <Code>POST /v1/events</Code> accepts a string{" "}
                  <Code>type</Code> and an object <Code>payload</Code>. The payload
                  is stored as JSONB and rendered verbatim into the delivery body.
                </P>
                <CodeBlock code={INGEST_SHELL} title="publish.sh" className="mt-4" />
                <div className="mt-4 overflow-hidden rounded-lg border border-border">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-muted/40 text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Field</th>
                        <th className="px-3 py-2 font-medium">Required</th>
                        <th className="px-3 py-2 font-medium">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70 text-muted-foreground">
                      <tr>
                        <td className="px-3 py-2 font-mono text-foreground">type</td>
                        <td className="px-3 py-2">yes</td>
                        <td className="px-3 py-2">1–255 chars, matched against endpoint subscriptions</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-mono text-foreground">payload</td>
                        <td className="px-3 py-2">yes</td>
                        <td className="px-3 py-2">JSON object, 256 KB request cap</td>
                      </tr>
                      <tr>
                        <td className="px-3 py-2 font-mono text-foreground">Idempotency-Key</td>
                        <td className="px-3 py-2">no</td>
                        <td className="px-3 py-2">Header; retries return the original event id with 200</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <P>
                  Subscribe an endpoint to <Code>*</Code> to receive every event
                  type. Otherwise fan-out matches the event type exactly.
                </P>
              </section>

              <section>
                <H2 id="endpoints">Endpoints</H2>
                <P>
                  Endpoints are HTTPS destinations with an explicit event-type
                  allowlist. Creating one validates the target against SSRF rules
                  and returns its signing secret exactly once.
                </P>
                <CodeBlock code={ENDPOINT_CREATE_SHELL} title="endpoints.sh" className="mt-4" />

                <div className="mt-4 overflow-hidden rounded-lg border border-border">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-muted/40 text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Method</th>
                        <th className="px-3 py-2 font-medium">Path</th>
                        <th className="px-3 py-2 font-medium">Purpose</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70 text-muted-foreground">
                      {[
                        ["GET", "/v1/endpoints", "List endpoints"],
                        ["POST", "/v1/endpoints", "Create + reveal secret"],
                        ["GET", "/v1/endpoints/:id", "Read one endpoint"],
                        ["PATCH", "/v1/endpoints/:id", "Change url, eventTypes or active"],
                        ["POST", "/v1/endpoints/:id/rotate-secret", "Rotate signing secret"],
                        ["POST", "/v1/endpoints/:id/replay-dead", "Requeue every dead delivery"],
                      ].map(([method, path, purpose]) => (
                        <tr key={path}>
                          <td className="px-3 py-2 font-mono text-foreground">{method}</td>
                          <td className="px-3 py-2 font-mono">{path}</td>
                          <td className="px-3 py-2">{purpose}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <CodeBlock code={ENDPOINT_PATCH_SHELL} title="mutations.sh" className="mt-4" />
                <P>
                  Pausing an endpoint stops new fan-out but keeps its ledger.
                  Rotation keeps the previous secret valid for an overlap window,
                  and deliveries carry a signature for both secrets during it.
                </P>
              </section>

              <section>
                <H2 id="deliveries">Deliveries</H2>
                <P>
                  A delivery is the pairing of one event with one endpoint. The
                  ledger records status, attempt count and every attempt&apos;s
                  status code, latency and error.
                </P>
                <CodeBlock
                  code={`GET /v1/deliveries?status=dead&endpointId=<uuid>&limit=50
GET /v1/deliveries/:id
POST /v1/deliveries/:id/replay   # only when status = dead`}
                  title="deliveries.http"
                  className="mt-4"
                />
                <P>
                  Replay resets the attempt sequence and requeues the delivery
                  against the endpoint&apos;s current URL and secret. The original
                  attempt history is retained.
                </P>
              </section>

              <section>
                <H2 id="retries">Retries & the dead-letter queue</H2>
                <P>
                  Deliveries retry with exponential backoff plus full jitter, up
                  to eight attempts. Transport failures, 5xx responses and 429 are
                  retryable; other 4xx responses are terminal. Endpoint-level
                  circuit breaking prevents a failing destination from consuming
                  the whole worker pool.
                </P>
                <P>
                  After the final attempt the delivery becomes <Code>dead</Code>.
                  Dead deliveries remain visible and replayable for the retention
                  window; replaying one — or the endpoint&apos;s whole backlog —
                  puts it back through the same worker path.
                </P>
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  {[
                    { label: "Max attempts", value: "8" },
                    { label: "Backoff", value: "exp + jitter" },
                    { label: "Retention", value: "90 days" },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg border border-border bg-card px-3 py-2.5">
                      <p className="text-[9px] uppercase tracking-[0.14em] text-muted-foreground">{item.label}</p>
                      <p className="mt-1 font-mono text-sm text-foreground">{item.value}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <H2 id="signatures">Verify signatures</H2>
                <P>
                  Every delivery is signed with HMAC-SHA256 over{" "}
                  <Code>id.timestamp.rawBody</Code> using the endpoint secret. The
                  digest is base64 and prefixed with <Code>v1,</Code>.
                </P>
                <CodeBlock code={HEADERS_TS} title="delivery headers" language="json" className="mt-4" />
                <CodeBlock code={VERIFY_TS} title="verify.ts" language="ts" className="mt-4" />
                <P>
                  Verify against the raw request body before JSON parsing, and
                  reject timestamps outside your tolerance window. During secret
                  rotation the header contains multiple space-separated
                  signatures; accept a delivery if any candidate matches.
                </P>
              </section>

              <section>
                <H2 id="metrics">Metrics</H2>
                <P>
                  <Code>GET /v1/metrics?days=7</Code> returns producer-scoped
                  rollups for 1–90 days: daily series, outcome totals, attempt
                  latency percentiles and the endpoints with the most dead
                  letters.
                </P>
                <CodeBlock code={METRICS_SHELL} title="metrics.sh" className="mt-4" />
                <CodeBlock code={METRICS_JSON} title="200 OK" language="json" className="mt-4" />
              </section>

              <section>
                <H2 id="errors">Errors</H2>
                <P>
                  Failures use a JSON body with an <Code>error</Code> string and,
                  for validation problems, a <Code>details</Code> array.
                </P>
                <div className="mt-4 overflow-hidden rounded-lg border border-border">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-muted/40 text-[9px] uppercase tracking-[0.14em] text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Status</th>
                        <th className="px-3 py-2 font-medium">Meaning</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70 text-muted-foreground">
                      {ERRORS.map((error) => (
                        <tr key={error.status}>
                          <td className="px-3 py-2 font-mono text-foreground">{error.status}</td>
                          <td className="px-3 py-2">{error.meaning}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <P>
                  Requests are rate limited per producer. A <Code>429</Code> means
                  back off; ingest is safe to retry with the same idempotency key.
                </P>
              </section>

              <div className="rounded-xl border border-border bg-card p-5">
                <p className="text-sm font-medium text-foreground">
                  Ready to send something?
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Create a workspace or open the console and publish your first
                  event in a couple of minutes.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button asChild size="sm">
                    <Link href="/sign-up">Create workspace</Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href="/dashboard">Open dashboard</Link>
                  </Button>
                </div>
              </div>
            </div>
          </article>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
