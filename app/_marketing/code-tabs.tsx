"use client";

import { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const SNIPPETS = {
  ingest: {
    label: "Ingest",
    filename: "publish.sh",
    code: `curl -X POST "$RELAY_API_URL/v1/events" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Idempotency-Key: order_1042" \\
  -d '{
    "type": "order.created",
    "payload": { "id": "ord_1042", "total": 12900 }
  }'

# 202 Accepted
# { "id": "evt_01J9..." }`,
  },
  subscribe: {
    label: "Subscribe",
    filename: "endpoint.sh",
    code: `curl -X POST "$RELAY_API_URL/v1/endpoints" \\
  -H "Authorization: Bearer $RELAY_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "url": "https://api.acme.dev/hooks",
    "eventTypes": ["order.created", "invoice.paid"]
  }'

# 201 Created — the response reveals
# the endpoint signing secret exactly once.`,
  },
  verify: {
    label: "Verify",
    filename: "verify.ts",
    code: `import { createHmac, timingSafeEqual } from "node:crypto";

const signature = req.headers["relay-signature"];
const timestamp = req.headers["relay-timestamp"];
const expected = createHmac("sha256", process.env.RELAY_ENDPOINT_SECRET)
  .update(\`\${timestamp}.\${rawBody}\`)
  .digest("hex");

if (!timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
  return res.status(401).end(); // forged or replayed
}`,
  },
} as const;

type SnippetKey = keyof typeof SNIPPETS;

export function CodeTabs({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState<SnippetKey | null>(null);

  async function copy(key: SnippetKey) {
    try {
      await navigator.clipboard.writeText(SNIPPETS[key].code);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      // Clipboard can be blocked by permissions; the code stays selectable.
    }
  }

  return (
    <Tabs defaultValue="ingest" className="gap-0">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-t-xl border border-b-0 border-border bg-card px-4 py-3">
        <TabsList className="bg-background/40">
          {(Object.keys(SNIPPETS) as SnippetKey[]).map((key) => (
            <TabsTrigger key={key} value={key}>
              {SNIPPETS[key].label}
            </TabsTrigger>
          ))}
        </TabsList>
        <span className="hidden items-center gap-1.5 font-mono text-[10px] text-muted-foreground sm:flex">
          <Terminal className="size-3" />
          {SNIPPETS.ingest.filename}
        </span>
      </div>

      {(Object.keys(SNIPPETS) as SnippetKey[]).map((key) => (
        <TabsContent key={key} value={key} className="mt-0">
          <div className="relative overflow-hidden rounded-b-xl border border-border bg-background">
            <button
              type="button"
              onClick={() => copy(key)}
              className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-md border border-border bg-card/80 px-2 py-1 font-mono text-[10px] text-muted-foreground backdrop-blur transition-colors hover:text-foreground"
              aria-label={`Copy ${SNIPPETS[key].label} snippet`}
            >
              {copied === key ? (
                <Check className="size-3 text-success" />
              ) : (
                <Copy className="size-3" />
              )}
              {copied === key ? "copied" : "copy"}
            </button>
            <pre
              className={cn(
                "overflow-x-auto p-5 font-mono text-[11px] leading-relaxed text-foreground/90 sm:text-xs",
                compact ? "max-h-64" : "max-h-96",
              )}
            >
              <code>{SNIPPETS[key].code}</code>
            </pre>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}
