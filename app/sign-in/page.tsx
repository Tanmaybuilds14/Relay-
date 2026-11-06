import type { Metadata } from "next";
import { firebaseConfigured } from "@/lib/firebase";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to the Relay webhook delivery console.",
};

export default function SignInPage() {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
  const enabled =
    firebaseConfigured() &&
    Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to inspect deliveries, rotate keys and replay anything that did not land."
    >
      <SignInForm config={config} enabled={enabled} />
    </AuthShell>
  );
}
