import type { LookupAddress, LookupOptions } from "node:dns";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { env } from "@relay/config";

export interface SsrfOptions {
  allowPrivateTargets?: boolean;
  allowHttp?: boolean;
}

interface ResolvedSsrfOptions {
  allowPrivateTargets: boolean;
  allowHttp: boolean;
}

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

const blocked = new BlockList();

blocked.addSubnet("0.0.0.0", 8, "ipv4");
blocked.addSubnet("10.0.0.0", 8, "ipv4");
blocked.addSubnet("100.64.0.0", 10, "ipv4");
blocked.addSubnet("127.0.0.0", 8, "ipv4");
blocked.addSubnet("169.254.0.0", 16, "ipv4");
blocked.addSubnet("172.16.0.0", 12, "ipv4");
blocked.addSubnet("192.0.0.0", 24, "ipv4");
blocked.addSubnet("192.0.2.0", 24, "ipv4");
blocked.addSubnet("192.88.99.0", 24, "ipv4");
blocked.addSubnet("192.168.0.0", 16, "ipv4");
blocked.addSubnet("198.18.0.0", 15, "ipv4");
blocked.addSubnet("198.51.100.0", 24, "ipv4");
blocked.addSubnet("203.0.113.0", 24, "ipv4");
blocked.addSubnet("224.0.0.0", 4, "ipv4");
blocked.addSubnet("240.0.0.0", 4, "ipv4");

blocked.addSubnet("::", 96, "ipv6");
blocked.addSubnet("64:ff9b::", 96, "ipv6");
blocked.addSubnet("64:ff9b:1::", 48, "ipv6");
blocked.addSubnet("100::", 64, "ipv6");
blocked.addSubnet("2001::", 32, "ipv6");
blocked.addSubnet("2001:db8::", 32, "ipv6");
blocked.addSubnet("2002::", 16, "ipv6");
blocked.addSubnet("fc00::", 7, "ipv6");
blocked.addSubnet("fe80::", 10, "ipv6");
blocked.addSubnet("ff00::", 8, "ipv6");

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    return blocked.check(address, "ipv4");
  }
  if (family === 6) {
    if (blocked.check(address, "ipv6")) {
      return true;
    }
    const mapped = address.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i);
    if (mapped?.[1]) {
      return blocked.check(mapped[1], "ipv4");
    }
    return false;
  }
  return true;
}

function resolveOptions(options: SsrfOptions): ResolvedSsrfOptions {
  const allowPrivateTargets =
    options.allowPrivateTargets ?? env.ALLOW_PRIVATE_TARGETS;
  return {
    allowPrivateTargets,
    allowHttp: options.allowHttp ?? allowPrivateTargets,
  };
}

function bareHostname(url: URL): string {
  return url.hostname.startsWith("[")
    ? url.hostname.slice(1, -1)
    : url.hostname;
}

export function parseTarget(
  rawUrl: string,
  options: SsrfOptions = {},
): URL {
  const resolved = resolveOptions(options);

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SsrfError("target is not a valid URL");
  }

  if (url.username || url.password) {
    throw new SsrfError("target URL must not contain credentials");
  }

  if (url.protocol !== "https:" && !(resolved.allowHttp && url.protocol === "http:")) {
    throw new SsrfError(`blocked protocol: ${url.protocol}`);
  }

  if (!url.hostname) {
    throw new SsrfError("target URL must include a hostname");
  }

  return url;
}

export function assertPublicAddress(
  address: string,
  options: SsrfOptions = {},
): void {
  const { allowPrivateTargets } = resolveOptions(options);
  if (allowPrivateTargets) {
    return;
  }
  if (isBlockedAddress(address)) {
    throw new SsrfError(`target address is not public: ${address}`);
  }
}

async function lookupAddresses(hostname: string): Promise<LookupAddress[]> {
  try {
    return await lookup(hostname, { all: true, verbatim: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new SsrfError(`DNS lookup failed for ${hostname}: ${message}`);
  }
}

export async function assertSafeTarget(
  rawUrl: string,
  options: SsrfOptions = {},
): Promise<URL> {
  const resolved = resolveOptions(options);
  const url = parseTarget(rawUrl, resolved);
  const addresses = await lookupAddresses(bareHostname(url));

  if (addresses.length === 0) {
    throw new SsrfError(`target did not resolve: ${url.hostname}`);
  }

  for (const address of addresses) {
    assertPublicAddress(address.address, resolved);
  }

  return url;
}

export type SafeLookup = (
  hostname: string,
  options: LookupOptions,
  callback: (
    error: NodeJS.ErrnoException | null,
    address: string | LookupAddress[],
    family?: number,
  ) => void,
) => void;

export function createSafeLookup(options: SsrfOptions = {}): SafeLookup {
  const resolved = resolveOptions(options);

  return (hostname, lookupOptions, callback) => {
    const family =
      lookupOptions.family === 4 || lookupOptions.family === 6
        ? lookupOptions.family
        : lookupOptions.family === "IPv4"
          ? 4
          : lookupOptions.family === "IPv6"
            ? 6
            : undefined;

    lookupAddresses(hostname)
      .then((addresses) => {
        for (const address of addresses) {
          assertPublicAddress(address.address, resolved);
        }

        const usable = family
          ? addresses.filter((address) => address.family === family)
          : addresses;
        const first = usable[0];

        if (!first) {
          throw new SsrfError(`no usable addresses for ${hostname}`);
        }

        if (lookupOptions.all) {
          callback(null, usable);
          return;
        }

        callback(null, first.address, first.family);
      })
      .catch((error: NodeJS.ErrnoException) => {
        callback(error, "", 0);
      });
  };
}