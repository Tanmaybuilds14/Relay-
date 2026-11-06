import type { ReactNode } from "react";
import type { AuthState } from "@/lib/auth";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow ? (
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            {description}
          </p>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Card({
  title,
  description,
  actions,
  children,
  className = "",
}: {
  title?: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-surface ${className}`}>
      {title ? (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-ink">{title}</h2>
            {description ? (
              <p className="mt-1 text-xs text-muted">{description}</p>
            ) : null}
          </div>
          {actions}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const toneClass =
    tone === "good"
      ? "text-emerald-300"
      : tone === "warn"
        ? "text-amber-300"
        : tone === "bad"
          ? "text-rose-300"
          : "text-ink";

  return (
    <div className="rounded-2xl border border-line bg-surface px-5 py-4">
      <p className="text-xs uppercase tracking-wider text-muted">{label}</p>
      <p className={`mt-2 font-mono text-2xl ${toneClass}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  pending: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  succeeded: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  dead: "border-rose-400/30 bg-rose-400/10 text-rose-200",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        STATUS_STYLES[status] ?? "border-line bg-raised text-muted"
      }`}
    >
      {status}
    </span>
  );
}

export function ActiveBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
        active
          ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
          : "border-line bg-raised text-muted"
      }`}
    >
      {active ? "active" : "paused"}
    </span>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="px-5 py-12 text-center">
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted">
        {description}
      </p>
    </div>
  );
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="h-11 animate-pulse rounded-xl border border-line bg-surface"
        />
      ))}
    </div>
  );
}

export function AuthSetupPanel({
  state,
}: {
  state: Extract<AuthState, { kind: "unconfigured" | "unmapped" }>;
}) {
  const title =
    state.kind === "unmapped"
      ? "Firebase user is not linked to a producer"
      : "Dashboard auth is not configured";

  return (
    <Card title={title}>
      <div className="space-y-4 px-5 py-5 text-sm leading-relaxed text-muted">
        <p>{state.reason}</p>
        {state.kind === "unmapped" ? (
          <div className="rounded-xl border border-line bg-raised px-4 py-3 font-mono text-xs text-ink">
            <p>pnpm --filter @relay/api link-user -- \\</p>
            <p>&nbsp;&nbsp;--uid {state.operator.uid} --producer &lt;producer-uuid&gt;</p>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-raised px-4 py-3 font-mono text-xs text-ink">
            <p>FIREBASE_PROJECT_ID=your-firebase-project</p>
            <p>NEXT_PUBLIC_FIREBASE_API_KEY=…</p>
            <p>NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com</p>
            <p>NEXT_PUBLIC_FIREBASE_APP_ID=…</p>
            <p className="text-muted">
              # local only: RELAY_API_KEY + RELAY_DASHBOARD_DEV_AUTH=true
            </p>
          </div>
        )}
        <p>
          Producer keys stay on the server: with Firebase enabled the dashboard verifies
          the ID token, maps your uid to a producer and calls the Relay API with that
          producer&apos;s key. See{" "}
          <span className="font-mono text-ink">lib/auth.ts</span> and{" "}
          <span className="font-mono text-ink">lib/firebase.ts</span>.
        </p>
      </div>
    </Card>
  );
}

export function ApiErrorPanel({ message }: { message: string }) {
  return (
    <Card title="Could not reach the Relay API">
      <div className="space-y-3 px-5 py-5 text-sm leading-relaxed text-muted">
        <p className="font-mono text-xs text-rose-300">{message}</p>
        <p>
          Start the API with{" "}
          <span className="font-mono text-ink">pnpm dev:api</span> and check that{" "}
          <span className="font-mono text-ink">RELAY_API_URL</span> points at it.
        </p>
      </div>
    </Card>
  );
}

export function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function shortUrl(value: string): string {
  try {
    const url = new URL(value);
    return `${url.host}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return value;
  }
}
