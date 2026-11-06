import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { firebaseConfigured } from "@/lib/firebase";
import { getAuthState } from "@/lib/auth";
import { SignInForm } from "../components/sign-in-form";
import { Card } from "../components/ui";

export const metadata: Metadata = {
  title: "Sign in — Relay",
};

export default async function SignInPage() {
  if (!firebaseConfigured()) {
    const auth = await getAuthState();
    if (auth.kind === "ready") {
      redirect("/");
    }
  }

  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
  const enabled =
    firebaseConfigured() &&
    Boolean(config.apiKey && config.authDomain && config.projectId);

  return (
    <div className="mx-auto max-w-md">
      <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand">
        Relay
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        The dashboard verifies your Firebase ID token on the server and maps your
        account to one producer. Your producer key stays server-side.
      </p>

      <div className="mt-6">
        <Card>
          <SignInForm config={config} enabled={enabled} />
        </Card>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-muted">
        Running locally without Firebase? Use the development operator instead: set{" "}
        <span className="font-mono text-ink">RELAY_API_KEY</span> and{" "}
        <span className="font-mono text-ink">RELAY_DASHBOARD_DEV_AUTH=true</span>, then
        open the{" "}
        <Link href="/" className="text-brand hover:underline">
          dashboard
        </Link>
        .
      </p>
    </div>
  );
}
