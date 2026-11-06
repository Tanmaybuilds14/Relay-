import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SsrfError,
  assertPublicAddress,
  createSafeLookup,
  parseTarget,
  type SafeLookup,
} from "@relay/security";

test("parseTarget rejects credentials in URL", () => {
  assert.throws(() => parseTarget("http://user:pass@example.com/hook"), SsrfError);
});

test("parseTarget rejects http URL when private targets disallowed", () => {
  assert.throws(
    () => parseTarget("http://example.com/hook", { allowPrivateTargets: false }),
    SsrfError,
  );
});

test("parseTarget accepts https URL", () => {
  const url = parseTarget("https://example.com/hook");
  assert.equal(url.hostname, "example.com");
  assert.equal(url.pathname, "/hook");
});

test("assertPublicAddress blocks loopback, RFC1918 and link-local v4", () => {
  const blockedV4 = [
    "127.0.0.1",
    "10.0.0.5",
    "172.16.4.4",
    "192.168.1.2",
    "169.254.169.254",
    "0.0.0.0",
    "100.64.1.1",
    "198.51.100.7",
  ];
  for (const address of blockedV4) {
    assert.throws(
      () => assertPublicAddress(address, { allowPrivateTargets: false }),
      SsrfError,
      `expected SsrfError for ${address}`,
    );
  }
});

test("assertPublicAddress blocks IPv6 loopback and pinned mapped v4", () => {
  const blockedV6 = ["::1", "::ffff:127.0.0.1", "fe80::1", "fc00::1", "::ffff:10.0.0.5"];
  for (const address of blockedV6) {
    assert.throws(
      () => assertPublicAddress(address, { allowPrivateTargets: false }),
      SsrfError,
      `expected SsrfError for ${address}`,
    );
  }
});

test("assertPublicAddress allows public addresses", () => {
  assert.doesNotThrow(() => assertPublicAddress("93.184.216.34", { allowPrivateTargets: false }));
  assert.doesNotThrow(() =>
    assertPublicAddress("2606:2800:220:1:248:1893:25c8:1946", { allowPrivateTargets: false }),
  );
});

test("createSafeLookup callback reports SsrfError for localhost", async () => {
  const lookup = createSafeLookup({ allowPrivateTargets: false }) as SafeLookup;
  const observed = await new Promise<NodeJS.ErrnoException | null>((resolve) => {
    lookup("localhost", {}, (error) => resolve(error));
  });
  assert.ok(observed, "expected an callback error for localhost");
  assert.equal(observed.name, "SsrfError");
});

test("createSafeLookup passes public addresses through to the callback", async () => {
  const lookup = createSafeLookup({ allowPrivateTargets: true }) as SafeLookup;
  const observed = await new Promise<{
    error: NodeJS.ErrnoException | null;
    address: string;
    family: number;
  }>((resolve) => {
    lookup("93.184.216.34", {}, (error, address, family) =>
      resolve({ error, address: Array.isArray(address) ? String(address[0]?.address) : String(address), family: family ?? 0 }),
    );
  });
  assert.equal(observed.error, null);
  assert.equal(observed.address, "93.184.216.34");
  assert.equal(observed.family, 4);
});
