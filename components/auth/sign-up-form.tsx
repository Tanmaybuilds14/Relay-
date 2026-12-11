"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import {
  createUserWithEmailAndPassword,
  getAuth,
  getIdToken,
  updateProfile,
} from "firebase/auth";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GoogleButton } from "@/components/auth/google-button";

function friendlyError(message: string): string {
  const code = message.match(/auth\/[a-z-]+/)?.[0] ?? "";
  switch (code) {
    case "auth/email-already-in-use":
      return "An account with this email already exists. Sign in instead.";
    case "auth/weak-password":
      return "Choose a password with at least 8 characters.";
    case "auth/invalid-email":
      return "That email address does not look right.";
    case "auth/network-request-failed":
      return "Could not reach Firebase. Check your connection.";
    case "auth/operation-not-allowed":
      return "Email/password sign-up is disabled for this project.";
    default:
      return message;
  }
}

export function SignUpForm({
  config,
  enabled,
}: {
  config: FirebaseOptions;
  enabled: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enabled || pending) return;
    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }

    setPending(true);
    setError(null);
    try {
      const app = getApps()[0] ?? initializeApp(config);
      const auth = getAuth(app);
      const credential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );
      if (name.trim()) {
        await updateProfile(credential.user, { displayName: name.trim() });
      }
      const idToken = await getIdToken(credential.user);

      const response = await fetch("/api/auth/sign-up", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ idToken, name: name.trim() }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(body?.error ?? "Could not create your workspace.");
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (caught) {
      setError(
        friendlyError(caught instanceof Error ? caught.message : "Sign-up failed."),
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
            Firebase Auth is not configured on this server, so new accounts
            cannot be created here. The local development operator skips
            accounts entirely.
          </AlertDescription>
        </Alert>
        <Button asChild className="w-full">
          <Link href="/dashboard">
            Continue to local dashboard
            <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <GoogleButton config={config} enabled={enabled} label="Sign up with Google" />

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
          or sign up with email
        </span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <div className="space-y-2">
        <Label htmlFor="name">Workspace name</Label>
        <Input
          id="name"
          autoComplete="organization"
          placeholder="Acme Engineering"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={pending}
          maxLength={80}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="email">Work email</Label>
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
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          placeholder="At least 8 characters"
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
            Provisioning workspace…
          </>
        ) : (
          <>
            Create workspace
            <ArrowRight className="size-4" />
          </>
        )}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        Already have an account?{" "}
        <Link href="/sign-in" className="text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
