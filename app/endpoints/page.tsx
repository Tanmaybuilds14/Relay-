import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ApiError, listEndpoints, type Endpoint } from "@/lib/api";
import { getAuthState } from "@/lib/auth";
import {
  ActiveBadge,
  ApiErrorPanel,
  AuthSetupPanel,
  Card,
  PageHeader,
  Skeleton,
  formatDateTime,
  shortUrl,
} from "../components/ui";

export default function EndpointsPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Endpoints"
        title="Customer endpoints"
        description="Every URL subscribed to this producer, with the event types it accepts and whether its breaker is paused."
      />
      <Suspense fallback={<Skeleton rows={5} />}>
        <EndpointsList />
      </Suspense>
    </div>
  );
}

async function EndpointsList() {
  const auth = await getAuthState();
  if (auth.kind === "anonymous") {
    redirect("/sign-in");
  }
  if (auth.kind !== "ready") {
    return <AuthSetupPanel state={auth} />;
  }

  let endpoints: Endpoint[];
  try {
    endpoints = await listEndpoints(auth.apiKey);
  } catch (error) {
    return (
      <ApiErrorPanel
        message={
          error instanceof ApiError ? error.message : "Failed to load endpoints."
        }
      />
    );
  }

  return (
    <Card
      title={`${endpoints.length} endpoint${endpoints.length === 1 ? "" : "s"}`}
      description="Secrets and rotation stay behind the API; the dashboard never sees them."
    >
      {endpoints.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="text-sm font-medium text-ink">No endpoints yet</p>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-muted">
            Create one with{" "}
            <span className="font-mono text-ink">
              POST /v1/endpoints
            </span>{" "}
            using this producer&apos;s API key.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-5 py-3 font-medium">URL</th>
                <th className="px-5 py-3 font-medium">Event types</th>
                <th className="px-5 py-3 font-medium">State</th>
                <th className="px-5 py-3 font-medium">API version</th>
                <th className="px-5 py-3 font-medium">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {endpoints.map((endpoint) => (
                <tr
                  key={endpoint.id}
                  className="transition-colors hover:bg-raised/60"
                >
                  <td className="max-w-[320px] px-5 py-3">
                    <p className="truncate font-mono text-xs text-ink">
                      {shortUrl(endpoint.url)}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted">
                      {endpoint.id.slice(0, 8)}
                    </p>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex flex-wrap gap-1">
                      {endpoint.eventTypes.map((type) => (
                        <span
                          key={type}
                          className="rounded-md border border-line bg-raised px-1.5 py-0.5 font-mono text-[11px] text-muted"
                        >
                          {type}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <ActiveBadge active={endpoint.active} />
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-muted">
                    {endpoint.apiVersion}
                  </td>
                  <td className="px-5 py-3 text-xs text-muted">
                    {formatDateTime(endpoint.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
