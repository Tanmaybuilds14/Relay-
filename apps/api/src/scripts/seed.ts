import { query, closePool } from "@relay/db";
import { generateEndpointSecret, encryptSecret, assertSafeTarget } from "@relay/security";
import { SsrfError } from "@relay/security";
import { generateApiKey, hashApiKey } from "../lib/apiKeys.js";

async function main(): Promise<void> {
  const name = process.argv[2] ?? "Demo Producer";
  const targetUrl = process.env.RECEIVER_URL ?? "http://127.0.0.1:4000/webhook";

  const key = generateApiKey();

  const producer = await query<{ id: string }>(
    "INSERT INTO producers (name, api_key_hash) VALUES ($1, $2) RETURNING id",
    [name, hashApiKey(key)],
  );

  console.log(`producer      ${producer.rows[0].id}`);
  console.log(`api key       ${key}`);
  console.log("              (copy it now: it is not stored in plaintext and not shown again)");

  try {
    await assertSafeTarget(targetUrl);
    const endpointSecret = generateEndpointSecret();
    const storedSecret = encryptSecret(endpointSecret);

    const endpoint = await query<{ id: string }>(
      "INSERT INTO endpoints (producer_id, url, event_types, secret) VALUES ($1, $2, $3::text[], $4) RETURNING id",
      [producer.rows[0].id, targetUrl, ["*"], storedSecret],
    );

    console.log(`endpoint      ${endpoint.rows[0].id}`);
    console.log(`endpoint url  ${targetUrl}`);
    console.log(`endpoint secret ${endpointSecret}`);
    console.log("              (copy it now: it is not stored in plaintext and not shown again)");
  } catch (error) {
    if (error instanceof SsrfError) {
      console.log(`endpoint      skipped (url rejected by SSRF guard: ${error.message})`);
      console.log("              create one via POST /v1/endpoints after fixing the URL");
    } else {
      throw error;
    }
  }

  await closePool();
}

main().catch((error) => {
  console.error("seed failed:", error instanceof Error ? error.message : error);
  closePool().catch(() => undefined).finally(() => process.exit(1));
});
