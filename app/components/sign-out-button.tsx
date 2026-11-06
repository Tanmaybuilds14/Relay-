"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await fetch("/api/auth/session", { method: "DELETE" });
        } finally {
          router.replace("/sign-in");
          router.refresh();
        }
      }}
      className="rounded-lg border border-line bg-raised px-3 py-1.5 text-xs text-muted transition-colors hover:text-ink disabled:opacity-60"
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
