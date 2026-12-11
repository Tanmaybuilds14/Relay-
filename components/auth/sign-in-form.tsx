"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { getAuth, getIdToken, signInWithEmailAndPassword } from "firebase/auth";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GoogleButton } from "@/components/auth/google-button";

function friendlyError(message: string): string {
  const code = message.match(/auth\/[a-z-]+/)?.[0] ?? "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Email or password is incorrect.";
    case "auth/too-many-requests":
      return "Too many attempts. Try again in a few minutes.";
    case "auth/network-request-failed":
      return "Could not reach Firebase. Check your connection.";
    case "auth/operation-not-allowed":
      return "Email/password sign-in is disabled for this project.";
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
    if (!enabled || pending) return;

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

      router.replace("/dashboard");
      router.refresh();
    } catch (caught) {
      setError(
        friendlyError(caught instanceof Error ? caught.message : "Sign-in failed."),
      );
    } finally {
      setPending(false);
    }
  }

  if (!enabled) {
    return (
      <div className="space-y-5">
        <Alert variant="warning">
          <AlertCircle />
          <AlertDescription>
            Firebase Auth is not configured on this server, so hosted sign-in is
            unavailable. In local development you can open the console with the
            development operator instead.
          </AlertDescription>
        </Alert>
        <Button asChild className="w-full">
          <Link href="/dashboard">
            Continue to local dashboard
            <ArrowRight className="size-4" />
          </Link>
        </Button>
        <p className="font-mono text-[10px] leading-relaxed text-muted-foreground">
          Set RELAY_API_KEY and RELAY_DASHBOARD_DEV_AUTH=true in .env.local.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <GoogleButton config={config} enabled={enabled} label="Continue with Google" />

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          or sign in with email
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          required
          placeholder="you@company.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={pending}
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <span className="text-[10px] text-muted-foreground/60">
            min. 8 characters
          </span>
        </div>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="••••••••"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={pending}
        />
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? (
          <>
            <Loader2 className="size-4 animate-spin" />
            Signing in…
          </>
        ) : (
          <>
            Sign in
            <ArrowRight className="size-4" />
          </>
        )}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        New to Relay?{" "}
        <Link href="/sign-up" className="text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
