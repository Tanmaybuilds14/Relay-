// The key helpers live in @relay/security so the dashboard can provision and
// rotate producer keys with exactly the same hashing as API authentication.
export {
  generateApiKey,
  hashApiKey,
  verifyApiKeyHash,
} from "@relay/security";
