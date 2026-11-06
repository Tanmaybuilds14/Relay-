import { NextResponse } from "next/server";
import { firebaseConfigured, verifyFirebaseIdToken } from "@/lib/firebase";
import { setSessionToken } from "@/lib/session";
import { provisionProducerForUser } from "@/lib/workspace";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Completes sign-up after the browser has created a Firebase user: verifies the ID
 * token, provisions a producer with a fresh API key if the uid has no mapping yet,
 * and starts the HttpOnly session. Idempotent, so retries after a dropped response
 * do not create a second producer.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!firebaseConfigured()) {
    return NextResponse.json(
      {
        error:
          "Firebase Auth is not configured. Set FIREBASE_PROJECT_ID on the dashboard server.",
      },
      { status: 503, headers: NO_STORE },
    );
  }

  const body = (await request.json().catch(() => null)) as {
    idToken?: unknown;
    name?: unknown;
  } | null;
  const idToken = typeof body?.idToken === "string" ? body.idToken : "";
  if (!idToken) {
    return NextResponse.json(
      { error: "idToken is required" },
      { status: 400, headers: NO_STORE },
    );
  }

  let identity;
  try {
    identity = await verifyFirebaseIdToken(idToken);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "invalid Firebase ID token",
      },
      { status: 401, headers: NO_STORE },
    );
  }

  const requestedName =
    typeof body?.name === "string" ? body.name.trim().slice(0, 80) : "";
  const fallback = identity.email?.split("@")[0]?.slice(0, 80) || "My workspace";
  const name = requestedName.length >= 2 ? requestedName : fallback;

  try {
    const { producerId, created } = await provisionProducerForUser({
      uid: identity.uid,
      email: identity.email,
      name,
    });
    await setSessionToken(idToken);
    return NextResponse.json(
      { ok: true, producerId, created },
      { headers: NO_STORE },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not provision the workspace.",
      },
      { status: 500, headers: NO_STORE },
    );
  }
}
