"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  getApps,
  initializeApp,
  type FirebaseOptions,
} from "firebase/app";
import {
  getAuth,
  getIdToken,
  signInWithEmailAndPassword,
} from "firebase/auth";

function friendlyError(message: string): string {
  const code = message.match(/auth\/[a-z-]+/)?.[0] ?? "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email or password is incorrect.";
    case "auth/too-many-requests":
      return "Too many sign-in attempts. Try again in a few minutes.";
    case "auth/network-request-failed":
      return "Could not reach Firebase. Check your network connection.";
    case "auth/operation-not-allowed":
      return "Email/password sign-in is disabled for this Firebase project.";
    default:
      return message;
  }
}

export function SignInForm({
  config,
  enabled,
}: {
  config: FirebaseOptions;
  enabled: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled) {
      return;
    }

    setPending(true);
    setError(null);
    try {
      const app = getApps()[0] ?? initializeApp(config);
      const credential = await signInWithEmailAndPassword(
        getAuth(app),
        email,
        password,
      );
      const idToken = await getIdToken(credential.user);

      const response = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(body?.error ?? "Could not start a dashboard session.");
      }

      router.replace("/");
      router.refresh();
    } catch (caught) {
      setError(
        friendlyError(
          caught instanceof Error ? caught.message : "Sign-in failed.",
        ),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5">
      <div className="space-y-1.5">
        <label
          htmlFor="email"
          className="block text-xs font-medium uppercase tracking-wider text-muted"
        >
          Email
        </label>
        <input
          id="email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={!enabled || pending}
          className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink outline-none focus:border-brand/50 disabled:opacity-60"
        />
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="password"
          className="block text-xs font-medium uppercase tracking-wider text-muted"
        >
          Password
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={!enabled || pending}
          className="w-full rounded-lg border border-line bg-raised px-3 py-2 text-sm text-ink outline-none focus:border-brand/50 disabled:opacity-60"
        />
      </div>

      <button
        type="submit"
        disabled={!enabled || pending}
        className="w-full rounded-lg border border-brand/40 bg-brand/10 px-4 py-2 text-sm font-medium text-brand transition-colors hover:bg-brand/20 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>

      {!enabled ? (
        <p className="text-xs leading-relaxed text-warning">
          Firebase client configuration is incomplete. Set FIREBASE_PROJECT_ID and
          NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN and
          NEXT_PUBLIC_FIREBASE_APP_ID, then restart the dashboard.
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-xs leading-relaxed text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}
