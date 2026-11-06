import { Redis } from "ioredis";
import { Queue } from "bullmq";
import { env } from "@relay/config";
import { redisOptions } from "./redis.js";

export const deliveriesQueueName = "deliveries";

export const MAX_ATTEMPTS = env.MAX_ATTEMPTS;

export interface DeliveryJobData {
  deliveryId: string;
  v: 1;
}

export function createConnection(): Redis {
  return new Redis(redisOptions());
}

export const deliveriesQueue = new Queue<DeliveryJobData>(deliveriesQueueName, {
  connection: redisOptions(),
  defaultJobOptions: {
    attempts: MAX_ATTEMPTS,
    backoff: { type: "custom" },
    removeOnComplete: { age: 24 * 60 * 60 },
    removeOnFail: false,
  },});
