import type { Metadata } from "next";
import type { FirebaseOptions } from "firebase/app";
import { firebaseConfigured } from "@/lib/firebase";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignInForm } from "@/components/auth/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to the Relay webhook delivery console.",
};

export default function SignInPage() {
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
      title="Welcome back"
      subtitle="Sign in to inspect deliveries, rotate keys and replay anything that did not land."
    >
      <SignInForm config={config} enabled={enabled} />
    </AuthShell>
  );
}
