/**
 * Firebase Auth integration point.
 *
 * The dashboard is designed to run behind Firebase Auth, but this repository has no
 * Firebase project wired up yet. To enable it:
 *
 *   1. `pnpm add firebase-admin`
 *   2. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY.
 *   3. Verify the session's Firebase ID token here (admin.auth().verifyIdToken()).
 *   4. Map the verified uid to a producer and return its API key from `lib/auth.ts`.
 *
 * Until then, `firebaseConfigured()` only reports whether credentials exist so the UI
 * can explain what is missing instead of silently falling back to an unauthenticated
 * dashboard.
 */
export function firebaseConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY,
  );
}
