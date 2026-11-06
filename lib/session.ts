import "server-only";
import { cookies } from "next/headers";

/**
 * The dashboard session is the caller's Firebase ID token, kept in an HttpOnly
 * cookie. It is verified on every request; a token older than its one-hour lifetime
 * is rejected, and the sign-in form posts a fresh one from the Firebase client SDK.
 */
export const SESSION_COOKIE = "relay_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60;

export async function getSessionToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value ?? null;
}

export async function setSessionToken(idToken: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, idToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSessionToken(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
