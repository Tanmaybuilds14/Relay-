import { redirect } from "next/navigation";

export default async function LegacyDeliveryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/dashboard/deliveries/${encodeURIComponent(id)}`);
}
