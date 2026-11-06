import type { Metadata } from "next";
import { firebaseConfigured } from "@/lib/firebase";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = {
  title: "Create a workspace",
  description: "Create a Relay workspace and start delivering webhooks.",
};

export default function SignUpPage() {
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
      title="Create your workspace"
      subtitle="One account, one producer, one API key. Your first events can be flowing in a couple of minutes."
    >
      <SignUpForm config={config} enabled={enabled} />
    </AuthShell>
  );
}
