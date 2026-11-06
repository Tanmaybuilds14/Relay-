import { Redis } from "ioredis";
import { env } from "@relay/config";
import { redisOptions } from "@relay/queue";
import { breakerOpen, createLogger } from "@relay/observability";

const logger = createLogger("worker.breaker");

const OPEN_KEY_PREFIX = "relay:breaker:open:";
const PROBE_KEY_PREFIX = "relay:breaker:probe:";
const FAILURE_KEY_PREFIX = "relay:breaker:failures:";
const SEMAPHORE_KEY_PREFIX = "relay:concurrency:";

const SEMAPHORE_TTL_SECONDS = 60;
const MAX_TRACKED_BREAKERS = 50;

const trackedEndpoints = new Set<string>();

function trackEndpoint(endpointId: string): void {
  if (!trackedEndpoints.has(endpointId) && trackedEndpoints.size < MAX_TRACKED_BREAKERS) {
    trackedEndpoints.add(endpointId);
  }
}

interface BreakerHandle {
  openState(endpointId: string): Promise<{ open: boolean; remainingMs: number }>;
  tryProbe(endpointId: string, guardMs: number): Promise<boolean>;
  clearProbe(endpointId: string): Promise<void>;
  recordFailure(endpointId: string): Promise<boolean>;
  recordSuccess(endpointId: string): Promise<void>;
  acquireSlot(endpointId: string): Promise<boolean>;
  releaseSlot(endpointId: string): Promise<void>;
  close(): void;
}

export function createBreaker(): BreakerHandle {
  const redis = new Redis(redisOptions());

  async function openState(endpointId: string) {
    const ttl = await redis.pttl(`${OPEN_KEY_PREFIX}${endpointId}`);
    if (ttl > 0) {
      trackEndpoint(endpointId);
      breakerOpen.set({ endpoint_id: endpointId }, 1);
      return { open: true, remainingMs: ttl };
    }
    return { open: false, remainingMs: 0 };
  }

  async function tryProbe(endpointId: string, guardMs: number) {
    const taken = await redis.set(
      `${PROBE_KEY_PREFIX}${endpointId}`,
      "1",
      "PX",
      guardMs,
      "NX",
    );
    return taken === "OK";
  }

  async function clearProbe(endpointId: string) {
    await redis.del(`${PROBE_KEY_PREFIX}${endpointId}`);
  }

  async function recordFailure(endpointId: string) {
    trackEndpoint(endpointId);
    const failures = await redis.incr(`${FAILURE_KEY_PREFIX}${endpointId}`);
    await redis.expire(`${FAILURE_KEY_PREFIX}${endpointId}`, 86_400, "NX");
    await clearProbe(endpointId);

    if (failures >= env.BREAKER_FAILURE_THRESHOLD) {
      await redis.set(`${OPEN_KEY_PREFIX}${endpointId}`, "1", "PX", env.BREAKER_COOLDOWN_MS);
      breakerOpen.set({ endpoint_id: endpointId }, 1);
      logger.warn({ endpointId, failures }, "circuit breaker opened");
      return true;
    }
    return false;
  }

  async function recordSuccess(endpointId: string) {
    await redis.del(
      `${FAILURE_KEY_PREFIX}${endpointId}`,
      `${OPEN_KEY_PREFIX}${endpointId}`,
      `${PROBE_KEY_PREFIX}${endpointId}`,
    );
    if (trackedEndpoints.has(endpointId)) {
      breakerOpen.set({ endpoint_id: endpointId }, 0);
    }
  }

  async function acquireSlot(endpointId: string) {
    const count = await redis.incr(`${SEMAPHORE_KEY_PREFIX}${endpointId}`);
    if (count > env.PER_ENDPOINT_CONCURRENCY) {
      await redis.decr(`${SEMAPHORE_KEY_PREFIX}${endpointId}`);
      return false;
    }
    await redis.expire(`${SEMAPHORE_KEY_PREFIX}${endpointId}`, SEMAPHORE_TTL_SECONDS);
    return true;
  }

  async function releaseSlot(endpointId: string) {
    const count = await redis.decr(`${SEMAPHORE_KEY_PREFIX}${endpointId}`);
    if (count < 0) {
      await redis.set(`${SEMAPHORE_KEY_PREFIX}${endpointId}`, "0");
    } else {
      await redis.expire(`${SEMAPHORE_KEY_PREFIX}${endpointId}`, SEMAPHORE_TTL_SECONDS);
    }
  }

  return {
    openState,
    tryProbe,
    clearProbe,
    recordFailure,
    recordSuccess,
    acquireSlot,
    releaseSlot,
    close: () => {
      redis.disconnect();
    },
  };
}

export const breaker = createBreaker();
