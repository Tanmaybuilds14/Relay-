import { firebaseConfigured } from "./firebase";

export interface Operator {
  uid: string;
  email: string | null;
  mode: "local-dev" | "firebase";
}

export type AuthState =
  | { kind: "ready"; operator: Operator; apiKey: string }
  | { kind: "unconfigured"; reason: string; firebaseConfigured: boolean };

const devAuthEnabled =
  process.env.NODE_ENV !== "production" ||
  process.env.RELAY_DASHBOARD_DEV_AUTH === "true";

/**
 * Resolves the operator for the current request.
 *
 * Producer mapping today: the dashboard uses the producer API key from RELAY_API_KEY,
 * so the API scopes every read and write to that producer. When Firebase Auth is wired
 * up, this function becomes: verify the ID token, map `uid` to a producer, and return
 * that producer's API key instead of the shared development key.
 */
export function getAuthState(): AuthState {
  if (firebaseConfigured()) {
    return {
      kind: "unconfigured",
      firebaseConfigured: true,
      reason:
        "Firebase credentials are set, but ID token verification is not wired up yet. Implement it in lib/firebase.ts and return the mapped producer API key from lib/auth.ts.",
    };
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
      "Set RELAY_API_KEY (and RELAY_API_URL if the API is not on http://127.0.0.1:3000) in .env for local use, or configure Firebase Auth.",
  };
}
