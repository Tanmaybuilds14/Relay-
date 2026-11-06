import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
} from "jose";
import {
  FirebaseTokenError,
  createFirebaseVerifier,
} from "../lib/firebase.ts";

const PROJECT_ID = "relay-test";

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

async function createFixture() {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = "test-key";
  jwk.alg = "RS256";
  jwk.use = "sig";

  return {
    privateKey,
    verifier: createFirebaseVerifier({
      projectId: PROJECT_ID,
      keys: createLocalJWKSet({ keys: [jwk] }),
    }),
  };
}

interface SignOptions {
  issuer?: string;
  audience?: string;
  expiresInSeconds?: number;
  subject?: string | null;
  authTime?: number | null;
  key?: PrivateKey;
}

async function sign(
  privateKey: PrivateKey,
  options: SignOptions = {},
): Promise<string> {
  const claims: Record<string, unknown> = { email: "ops@example.com" };
  if (options.authTime !== null) {
    claims.auth_time = options.authTime ?? Math.floor(Date.now() / 1000);
  }

  let token = new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuedAt()
    .setIssuer(
      options.issuer ?? `https://securetoken.google.com/${PROJECT_ID}`,
    )
    .setAudience(options.audience ?? PROJECT_ID)
    .setExpirationTime(
      Math.floor(Date.now() / 1000) + (options.expiresInSeconds ?? 3600),
    );

  if (options.subject !== null) {
    token = token.setSubject(options.subject ?? "firebase-uid-1");
  }

  return token.sign(options.key ?? privateKey);
}

test("accepts a signed Firebase ID token and returns uid and email", async () => {
  const { verifier, privateKey } = await createFixture();
  const identity = await verifier(await sign(privateKey));
  assert.equal(identity.uid, "firebase-uid-1");
  assert.equal(identity.email, "ops@example.com");
});

test("rejects a token from another Firebase project (issuer)", async () => {
  const { verifier, privateKey } = await createFixture();
  await assert.rejects(
    verifier(await sign(privateKey, { issuer: "https://securetoken.google.com/other" })),
    FirebaseTokenError,
  );
});

test("rejects a token minted for another audience", async () => {
  const { verifier, privateKey } = await createFixture();
  await assert.rejects(
    verifier(await sign(privateKey, { audience: "other-project" })),
    FirebaseTokenError,
  );
});

test("rejects an expired ID token", async () => {
  const { verifier, privateKey } = await createFixture();
  await assert.rejects(
    verifier(await sign(privateKey, { expiresInSeconds: -60 })),
    FirebaseTokenError,
  );
});

test("rejects a token without a subject", async () => {
  const { verifier, privateKey } = await createFixture();
  await assert.rejects(
    verifier(await sign(privateKey, { subject: null })),
    FirebaseTokenError,
  );
});

test("rejects a token without auth_time", async () => {
  const { verifier, privateKey } = await createFixture();
  await assert.rejects(
    verifier(await sign(privateKey, { authTime: null })),
    FirebaseTokenError,
  );
});

test("rejects a token signed by a key outside the project JWKS", async () => {
  const { verifier } = await createFixture();
  const foreign = await generateKeyPair("RS256");
  await assert.rejects(
    verifier(await sign(foreign.privateKey, { key: foreign.privateKey })),
    FirebaseTokenError,
  );
});
