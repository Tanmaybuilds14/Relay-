import type { Metadata } from "next";
import type { FirebaseOptions } from "firebase/app";
import { firebaseConfigured } from "@/lib/firebase";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/sign-up-form";

export const metadata: Metadata = {
  title: "Create a workspace",
  description: "Create a Relay workspace and start delivering webhooks.",
};

export default function SignUpPage() {
  const appId = process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ?? "";
  const config: FirebaseOptions = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    ...(appId ? { appId } : {}),
  };
  // Email/password sign-in needs the API key, auth domain and project id only;
  // the web app id is optional for the modular SDK, so it is passed when set.
  const enabled =
    firebaseConfigured() &&
    Boolean(config.apiKey && config.authDomain && config.projectId);

  return (
    <AuthShell
      title="Create your workspace"
      subtitle="One account, one producer, one API key. Your first events can be flowing in a couple of minutes."
    >
      <SignUpForm config={config} enabled={enabled} />
    </AuthShell>
  );
}
