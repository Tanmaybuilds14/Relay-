import { redirect } from "next/navigation";

export default function LegacyEndpointsPage() {
  redirect("/dashboard/endpoints");
}
