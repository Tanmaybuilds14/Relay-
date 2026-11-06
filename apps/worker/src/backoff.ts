import { randomInt } from "node:crypto";

export const DEFAULT_RETRY_SCHEDULE_MS = [
  30_000,
  120_000,
  600_000,
  1_800_000,
  3_600_000,
  10_800_000,
  21_600_000,
  43_200_000,
];

function schedule(): number[] {
  const raw = process.env.RETRY_SCHEDULE_MS;
  if (!raw) {
    return DEFAULT_RETRY_SCHEDULE_MS;
  }
  const parsed = raw
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value) && value >= 0);
  return parsed.length > 0 ? parsed : DEFAULT_RETRY_SCHEDULE_MS;
}

export function startRetryDelay(attemptsMade: number): number {
  const values = schedule();
  const index = Math.min(Math.max(attemptsMade - 1, 0), values.length - 1);
  const base = values[index];
  if (base <= 0) {
    return 0;
  }
  return randomInt(0, base);
}

export function nextAttemptNumber(currentAttempt: number): number {
  return currentAttempt + 1;
}
