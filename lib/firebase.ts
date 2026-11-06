import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";

/**
 * Firebase Auth integration.
 *
 * ID tokens are ordinary RS256 JWTs signed by Google's secure token service, so
 * verification only needs the Firebase project id: the issuer, the audience and the
 * JWKS URL are all derived from it. No service-account private key is required, and
 * nothing outside this file (or the browser's public Firebase config) is a secret.
 *
 * The verifier accepts an optional key set so tests can verify tokens signed by a
 * locally generated key pair instead of calling Google.
 */

const FIREBASE_JWKS_URL = new URL(
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
);

export interface FirebaseIdentity {
  uid: string;
  email: string | null;
}

export type FirebaseVerifier = (idToken: string) => Promise<FirebaseIdentity>;

export class FirebaseTokenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FirebaseTokenError";
  }
}

export function firebaseProjectId(): string | null {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  return projectId && projectId.length > 0 ? projectId : null;
}

export function firebaseConfigured(): boolean {
  return firebaseProjectId() !== null;
}

export function createFirebaseVerifier(options: {
  projectId: string;
  keys?: JWTVerifyGetKey;
}): FirebaseVerifier {
  const keys = options.keys ?? createRemoteJWKSet(FIREBASE_JWKS_URL);

  return async (idToken) => {
    let payload: Record<string, unknown>;
    try {
      const verified = await jwtVerify(idToken, keys, {
        issuer: `https://securetoken.google.com/${options.projectId}`,
        audience: options.projectId,
        algorithms: ["RS256"],
      });
      payload = verified.payload as Record<string, unknown>;
    } catch (error) {
      throw new FirebaseTokenError(
        `invalid Firebase ID token: ${
          error instanceof Error ? error.message : "verification failed"
        }`,
      );
    }

    if (typeof payload.sub !== "string" || payload.sub.length === 0) {
      throw new FirebaseTokenError("Firebase ID token has no subject");
    }
    // Firebase guarantees auth_time; require it so a token minted by another
    // issuer with the same project audience cannot pass as a dashboard session.
    if (typeof payload.auth_time !== "number") {
      throw new FirebaseTokenError("Firebase ID token has no auth_time");
    }

    return {
      uid: payload.sub,
      email: typeof payload.email === "string" ? payload.email : null,
    };
  };
}

const verifiers = new Map<string, FirebaseVerifier>();

/** Verifies a token with the configured project, caching the remote key set. */
export async function verifyFirebaseIdToken(
  idToken: string,
): Promise<FirebaseIdentity> {
  const projectId = firebaseProjectId();
  if (!projectId) {
    throw new FirebaseTokenError("FIREBASE_PROJECT_ID is not configured");
  }

  let verifier = verifiers.get(projectId);
  if (!verifier) {
    verifier = createFirebaseVerifier({ projectId });
    verifiers.set(projectId, verifier);
  }
  return verifier(idToken);
}
