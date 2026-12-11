"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  getIdToken,
  signInWithPopup,
} from "firebase/auth";
import { AlertCircle, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

function friendlyError(message: string): string {
  const code = message.match(/auth\/[a-z-]+/)?.[0] ?? "";
  switch (code) {
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";
    case "auth/cancelled-popup-request":
      return "Another sign-in popup is already open.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in popup. Allow popups for this site and try again.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized for Google sign-in in the Firebase console.";
    case "auth/operation-not-allowed":
      return "Google sign-in is disabled for this Firebase project.";
    case "auth/account-exists-with-different-credential":
      return "That email already has a password account. Sign in with email instead.";
    case "auth/network-request-failed":
      return "Could not reach Firebase. Check your connection.";
    default:
      return message;
  }
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" aria-hidden="true" className="size-4">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

/**
 * Google sign-in through a Firebase popup.
 *
 * The verified ID token is posted to the sign-up route, which is idempotent: a
 * Google uid without a mapping gets a producer provisioned, and a returning uid
 * simply resolves its existing one. Either way the HttpOnly session starts here,
 * so Google works from both the sign-in and sign-up pages.
 */
export function GoogleButton({
  config,
  enabled,
  label,
}: {
  config: FirebaseOptions;
  enabled: boolean;
  label: string;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    if (!enabled || pending) return;

    setPending(true);
    setError(null);
    try {
      const app = getApps()[0] ?? initializeApp(config);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      const credential = await signInWithPopup(getAuth(app), provider);
      const idToken = await getIdToken(credential.user);

      const response = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken, name: credential.user.displayName ?? "" }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(body?.error ?? "Could not start a dashboard session.");
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (caught) {
      setError(
        friendlyError(
          caught instanceof Error ? caught.message : "Google sign-in failed.",
        ),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={handleClick}
        disabled={!enabled || pending}
      >
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Connecting to Google…
          </>
        ) : (
          <>
            <GoogleMark />
            {label}
          </>
        )}
      </Button>

      {error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
