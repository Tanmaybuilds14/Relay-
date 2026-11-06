import { Suspense, type ReactElement } from "react";
import { redirect } from "next/navigation";

async function LegacyRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<ReactElement> {
  const { id } = await params;
  redirect(`/dashboard/deliveries/${encodeURIComponent(id)}`);
}

export default function LegacyDeliveryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={null}>
      <LegacyRedirect params={params} />
    </Suspense>
  );
}
