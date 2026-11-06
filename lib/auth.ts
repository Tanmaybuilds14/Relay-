import "server-only";
import {
  operatorFromIdentity,
  resolveProducerForUser,
  type Operator,
} from "./auth-core.ts";
import {
  FirebaseTokenError,
  firebaseConfigured,
  verifyFirebaseIdToken,
} from "./firebase.ts";
import { getSessionToken } from "./session.ts";

export type { Operator } from "./auth-core.ts";

export type AuthState =
  | { kind: "ready"; operator: Operator; apiKey: string }
  | { kind: "anonymous"; reason: string }
  | {
      kind: "unmapped";
      operator: Operator;
      reason: string;
      firebaseConfigured: true;
    }
  | {
      kind: "unconfigured";
      reason: string;
      firebaseConfigured: boolean;
    };

const devAuthEnabled =
  process.env.NODE_ENV !== "production" ||
  process.env.RELAY_DASHBOARD_DEV_AUTH === "true";

/**
 * Resolves the operator for the current request.
 *
 * With FIREBASE_PROJECT_ID set, the HttpOnly session cookie is verified as a Firebase
 * ID token and `uid` is mapped to a producer in `producer_users`; the dashboard then
 * calls the API with that producer's key, server-side only.
 *
 * Without Firebase (and outside production, or with RELAY_DASHBOARD_DEV_AUTH=true),
 * the dashboard runs as a single local development operator using RELAY_API_KEY.
 */
export async function getAuthState(): Promise<AuthState> {
  if (firebaseConfigured()) {
    const token = await getSessionToken();
    if (!token) {
      return {
        kind: "anonymous",
        reason: "Sign in with Firebase to open the dashboard.",
      };
    }

    let identity;
    try {
      identity = await verifyFirebaseIdToken(token);
    } catch (error) {
      if (error instanceof FirebaseTokenError) {
        return {
          kind: "anonymous",
          reason: `Session is no longer valid (${error.message}). Sign in again.`,
        };
      }
      throw error;
    }

    const operator = operatorFromIdentity(identity);
    const mapped = await resolveProducerForUser(identity.uid);
    if (!mapped) {
      return {
        kind: "unmapped",
        firebaseConfigured: true,
        operator,
        reason: `Firebase user ${identity.uid} is not linked to a producer.`,
      };
    }

    return { kind: "ready", operator, apiKey: mapped.apiKey };
  }

  const apiKey = process.env.RELAY_API_KEY;
  if (devAuthEnabled && apiKey) {
    return {
      kind: "ready",
      apiKey,
      operator: { uid: "local-dev", email: null, mode: "local-dev" },
    };
  }

  return {
    kind: "unconfigured",
    firebaseConfigured: false,
    reason:
      "Firebase Auth is not configured and the local development operator is unavailable. Set FIREBASE_PROJECT_ID (plus the NEXT_PUBLIC_FIREBASE_* client config) or, for local use, RELAY_API_KEY and RELAY_DASHBOARD_DEV_AUTH=true.",
  };
}
