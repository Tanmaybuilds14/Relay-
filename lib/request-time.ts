import "server-only";
import { connection } from "next/server";

/**
 * Defers the calling server component to request time.
 *
 * The dashboard verifies a Firebase ID token on every render, and jose's
 * `jwtVerify` reads the current clock (`Date.now()`) to check `exp`/`iat`/`nbf`.
 * Under Cache Components the route shell is prerendered, where that read is an
 * unstable value Next.js refuses, so the auth work has to happen once a real
 * request exists. A layout and its pages render concurrently, so every segment
 * that reads the session calls this itself instead of relying on the layout.
 *
 * Call this only from a server component. `connection()` throws outside a
 * render, which is why the server actions that reuse `getAuthState()` skip it.
 */
export async function ensureRequestTime(): Promise<void> {
  await connection();
}
