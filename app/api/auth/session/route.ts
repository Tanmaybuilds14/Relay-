import { NextResponse } from "next/server";
import { firebaseConfigured, verifyFirebaseIdToken } from "@/lib/firebase";
import { clearSessionToken, setSessionToken } from "@/lib/session";

const NO_STORE = { "cache-control": "no-store" };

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
  } | null;
  const idToken = typeof body?.idToken === "string" ? body.idToken : "";
  if (idToken.length === 0) {
    return NextResponse.json(
      { error: "idToken is required" },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const identity = await verifyFirebaseIdToken(idToken);
    await setSessionToken(idToken);
    return NextResponse.json(
      { ok: true, uid: identity.uid, email: identity.email },
      { headers: NO_STORE },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "invalid Firebase ID token",
      },
      { status: 401, headers: NO_STORE },
    );
  }
}

export async function DELETE(): Promise<NextResponse> {
  await clearSessionToken();
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
